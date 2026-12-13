import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuenNodeCategory, Prisma } from '@prisma/client';
import { NodeRepository } from './node.repository';
import { TagRepository } from './tag.repository';
import { NodeMapper } from './node.mapper';
import { NodeDto, NodeAttributeResponseDto } from '../../dto/node.dto';
import { RealtimeGateway } from 'src/realtime/realtime.gateway';
import { AuenNodeWithAttributes, DefaultChildSpec, NodeCreationContext } from '../node-strategy/node-strategy.interface';
import { StrategyFactory } from '../node-strategy/strategy.factory';

const CAN_HAVE_CHILDREN = new Set<AuenNodeCategory>([
  AuenNodeCategory.out_logic_or,
  AuenNodeCategory.out_logic_and,
  AuenNodeCategory.out_thermostat,
  AuenNodeCategory.fake,
]);

const ALWAYS_LOGICAL = new Set<AuenNodeCategory>([
  AuenNodeCategory.fake,
  AuenNodeCategory.out_thermostat,
]);

// Default of isLogical on creation when the request omits it (and does not link an IoT component).
const LOGICAL_BY_DEFAULT = new Set<AuenNodeCategory>([
  AuenNodeCategory.proxy_mirror,
]);

const CAN_HAVE_COMPONENT = new Set<AuenNodeCategory>([
  AuenNodeCategory.in_sensor,
  AuenNodeCategory.out_logic_or,
  AuenNodeCategory.out_logic_and,
  AuenNodeCategory.proxy_mirror,
  AuenNodeCategory.proxy_inverter,
]);

// Categorie che scrivono sul componente collegato (attuatori, o proxy che pilotano un output):
// un componente può avere al massimo un nodo di queste categorie. in_sensor (sola lettura) è escluso
// di proposito e può condividere liberamente lo stesso componente con altri nodi.
const EXCLUSIVE_COMPONENT_CATEGORIES = new Set<AuenNodeCategory>([
  AuenNodeCategory.out_logic_or,
  AuenNodeCategory.out_logic_and,
  AuenNodeCategory.proxy_mirror,
  AuenNodeCategory.proxy_inverter,
]);

@Injectable()
export class NodeBusiness {
  constructor(
    private readonly repository: NodeRepository,
    private readonly tagRepository: TagRepository,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  async findAll(tagId?: number): Promise<NodeDto[]> {
    const list = await this.repository.findAll(tagId);
    return list.map(NodeMapper.toDto);
  }

  async findById(id: number): Promise<NodeDto> {
    const entity = await this._findNodeEntity(id);
    return NodeMapper.toDto(entity);
  }

  findAllWithAttributes(): Promise<AuenNodeWithAttributes[]> {
    return this.repository.findAllWithAttributes() as unknown as Promise<AuenNodeWithAttributes[]>;
  }

  setDesiredFromHardware(id: number, value: string) {
    return this.repository.setDesiredFromHardware(id, value);
  }

  async create(dto: NodeDto): Promise<NodeDto> {
    const nodeType = await this.repository.findTypeById(dto.typeId!);
    const isAlwaysLogical = nodeType ? ALWAYS_LOGICAL.has(nodeType.category) : false;
    const defaultIsLogical = nodeType != null && LOGICAL_BY_DEFAULT.has(nodeType.category) && dto.iotComponentId == null;
    const resolvedIsLogical = isAlwaysLogical ? true : (dto.isLogical ?? defaultIsLogical);
    const resolvedIotComponentId = isAlwaysLogical ? null : (dto.iotComponentId ?? null);

    if (resolvedIsLogical && resolvedIotComponentId != null) {
      throw new BadRequestException('A logical node (isLogical=true) cannot have an IoT component');
    }
    if (resolvedIotComponentId != null) {
      await this._assertIotComponentAllowed(dto.typeId!);
      await this._assertComponentNotUsed(resolvedIotComponentId, nodeType!.category);
    }
    if (dto.parentId != null) {
      await this._assertParentCanHaveChildren(dto.parentId);
    }

    const inputAttributes = (dto.attributes ?? []).filter(a => a.attributeId != null) as Array<{ attributeId: number; value: string }>;
    await this._assertAttributeHierarchy(inputAttributes);
    await this._assertRequiredAttributes(dto.typeId!, inputAttributes);

    const strategy = nodeType ? StrategyFactory.getStrategy(nodeType.category) : null;

    const newNodeId = await this.repository.transaction(async (tx) => {
      const node = await this.repository.create({
        code: dto.code ?? null,
        description: dto.description,
        typeId: dto.typeId!,
        parentId: dto.parentId,
        iotComponentId: resolvedIotComponentId,
        isLogical: resolvedIsLogical,
        attributes: inputAttributes,
      }, tx);

      if (strategy?.onCreate) {
        const ctx: NodeCreationContext = {
          nodeId: node.id,
          createChild: (spec) => this._createAutoChild(spec, node.id, tx),
        };
        await strategy.onCreate(ctx);
      }

      return node.id;
    });

    return NodeMapper.toDto((await this.repository.findById(newNodeId))!);
  }

  async update(id: number, dto: NodeDto): Promise<NodeDto> {
    const existing = await this._findNodeEntity(id);
    const typeId = dto.typeId ?? existing.typeId;
    const nodeType = await this.repository.findTypeById(typeId);
    const isAlwaysLogical = nodeType ? ALWAYS_LOGICAL.has(nodeType.category) : false;

    if (isAlwaysLogical && dto.isLogical === false) {
      throw new BadRequestException(`Nodes of category "${nodeType?.category}" are always logical`);
    }
    const resolvedIsLogical = isAlwaysLogical ? true : (dto.isLogical ?? existing.isLogical);
    if (!isAlwaysLogical && resolvedIsLogical && dto.iotComponentId != null) {
      throw new BadRequestException('A logical node (isLogical=true) cannot have an IoT component');
    }
    const resolvedIotComponentId = resolvedIsLogical
      ? null
      : (dto.iotComponentId !== undefined ? dto.iotComponentId : existing.iotComponentId);
    const categoryChanging = nodeType != null && existing.type.category !== nodeType.category;
    if (resolvedIotComponentId != null && (resolvedIotComponentId !== existing.iotComponentId || categoryChanging)) {
      await this._assertIotComponentAllowed(typeId);
      await this._assertComponentNotUsed(resolvedIotComponentId, nodeType!.category, id);
    }
    if (dto.parentId != null && dto.parentId !== existing.parentId) {
      await this._assertParentCanHaveChildren(dto.parentId);
    }

    const typeChanging = dto.typeId != null && dto.typeId !== existing.typeId;

    let inputAttributes: Array<{ attributeId: number; value: string }> | undefined;
    if (dto.attributes !== undefined) {
      inputAttributes = (dto.attributes).filter(a => a.attributeId != null) as Array<{ attributeId: number; value: string }>;
      await this._assertAttributeHierarchy(inputAttributes);
      await this._assertRequiredAttributes(typeId, inputAttributes);
    } else if (typeChanging) {
      const existingAttributes = existing.attributes.map((a: any) => ({ attributeId: a.attributeId, value: a.value }));
      await this._assertRequiredAttributes(typeId, existingAttributes);
    }

    const entity = await this.repository.update(id, {
      code: dto.code,
      description: dto.description,
      typeId: dto.typeId,
      parentId: dto.parentId,
      iotComponentId: resolvedIotComponentId !== existing.iotComponentId ? resolvedIotComponentId : undefined,
      isLogical: resolvedIsLogical !== existing.isLogical ? resolvedIsLogical : undefined,
      attributes: inputAttributes,
    });
    return NodeMapper.toDto(entity);
  }

  async delete(id: number): Promise<void> {
    await this._findNodeEntity(id);
    await this.repository.delete(id);
  }

  async setParent(id: number, parentId: number): Promise<NodeDto> {
    await this._findNodeEntity(id);
    await this._assertParentCanHaveChildren(parentId);
    const entity = await this.repository.setParent(id, parentId);
    return NodeMapper.toDto(entity);
  }

  async removeParent(id: number): Promise<NodeDto> {
    await this._findNodeEntity(id);
    const entity = await this.repository.removeParent(id);
    return NodeMapper.toDto(entity);
  }

  async setManualValue(id: number, value: string): Promise<NodeDto> {
    const node = await this._findNodeEntity(id);
    if (node.type.category !== AuenNodeCategory.node_manual_target) {
      throw new BadRequestException(`Node ${id} is not of category node_manual_target`);
    }
    const updated = await this.repository.setManualValue(id, value);
    this.realtimeGateway.emitNodeUpdate({
      nodeId: updated.id,
      desiredValue: updated.desiredValue,
      actualValue: updated.actualValue,
      desiredValueUpdatedAt: updated.desiredValueUpdatedAt,
      actualValueUpdatedAt: updated.actualValueUpdatedAt,
    });
    return NodeMapper.toDto(updated);
  }

  async findAttributes(nodeId: number): Promise<NodeAttributeResponseDto[]> {
    const rows = await this.repository.findAttributes(nodeId);
    return rows.map(NodeMapper.toAttributeDto);
  }

  async upsertAttribute(nodeId: number, attributeId: number, value: string): Promise<NodeAttributeResponseDto> {
    await this._findNodeEntity(nodeId);
    const attrType = await this.repository.findAttributeTypeById(attributeId);
    if (attrType?.parentId != null && !(await this.repository.findAttribute(nodeId, attrType.parentId))) {
      throw new BadRequestException(
        `Attribute "${attrType.code}" is a child attribute: set its parent attribute (id ${attrType.parentId}) on node ${nodeId} first`,
      );
    }
    if (attrType?.dataType === 'select' && attrType.options) {
      let opts: { value: string }[] = [];
      try { opts = JSON.parse(attrType.options); } catch { /* invalid options, skip validation */ }
      if (opts.length > 0 && !opts.some(o => o.value === value)) {
        throw new BadRequestException(`"${value}" is not a valid option for attribute ${attrType.code}`);
      }
    }
    const row = await this.repository.upsertAttribute(nodeId, attributeId, value);
    return NodeMapper.toAttributeDto(row);
  }

  async deleteAttribute(nodeId: number, attributeId: number): Promise<void> {
    await this._findNodeEntity(nodeId);
    if (!(await this.repository.findAttribute(nodeId, attributeId))) {
      throw new NotFoundException(`Attribute ${attributeId} is not set on node ${nodeId}`);
    }
    const children = await this.repository.findChildAttributeTypeIds(attributeId);
    await this.repository.deleteAttributes(nodeId, [attributeId, ...children.map(c => c.id)]);
  }

  async clone(id: number, override: NodeDto): Promise<NodeDto> {
    const allNodes = await this.repository.findAllRaw();
    const rootNode = allNodes.find(n => n.id === id);
    if (!rootNode) throw new NotFoundException(`Node ${id} not found`);

    const childrenMap = new Map<number, typeof allNodes>();
    allNodes.forEach(n => {
      if (n.parentId != null) {
        if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
        childrenMap.get(n.parentId)!.push(n);
      }
    });

    const subtree: typeof allNodes = [];
    const collectDfs = (nodeId: number) => {
      const node = allNodes.find(n => n.id === nodeId);
      if (!node) return;
      subtree.push(node);
      (childrenMap.get(nodeId) ?? []).forEach(c => collectDfs(c.id));
    };
    collectDfs(id);

    const idMap = new Map<number, number>();
    await this.repository.transaction(async (tx) => {
      for (const node of subtree) {
        const isRoot = node.id === id;
        const newParentId = isRoot
          ? ('parentId' in override ? override.parentId ?? null : rootNode.parentId)
          : (idMap.get(node.parentId!) ?? null);
        const created = await this.repository.createRaw({
          code: isRoot && override.code ? override.code : node.code ?? null,
          description: isRoot ? override.description ?? node.description : node.description,
          typeId: isRoot && override.typeId != null ? override.typeId : node.typeId,
          parentId: newParentId,
          isLogical: node.isLogical,
          attributes: node.attributes.map(a => ({ attributeId: a.attributeId, value: a.value })),
          tags: node.tags.map(t => ({ tagId: t.tagId })),
        }, tx);
        idMap.set(node.id, created.id);
      }
    });

    return NodeMapper.toDto((await this.repository.findById(idMap.get(id)!))!);
  }

  async reorder(id: number, direction: 'up' | 'down'): Promise<NodeDto> {
    await this._findNodeEntity(id);
    const entity = await this.repository.reorder(id, direction);
    return NodeMapper.toDto(entity!);
  }

  async addTag(nodeId: number, tagId: number) {
    await this._findNodeEntity(nodeId);
    if (!(await this.tagRepository.findById(tagId))) throw new NotFoundException(`Tag ${tagId} not found`);
    return this.repository.addTag(nodeId, tagId);
  }

  async unlinkIotComponents(componentIds: number[]): Promise<number> {
    if (componentIds.length === 0) return 0;
    const { count } = await this.repository.clearIotComponent(componentIds);
    return count;
  }

  async removeTag(nodeId: number, tagId: number) {
    await this._findNodeEntity(nodeId);
    const { count } = await this.repository.removeTag(nodeId, tagId);
    if (count === 0) throw new NotFoundException(`Tag ${tagId} is not associated to node ${nodeId}`);
  }

  private async _findNodeEntity(id: number) {
    const entity = await this.repository.findById(id);
    if (!entity) throw new NotFoundException(`Node ${id} not found`);
    return entity;
  }

  private async _assertRequiredAttributes(typeId: number, provided: Array<{ attributeId: number; value: string }>) {
    const required = await this.repository.findTypeRequiredAttributeIds(typeId);
    if (required.length === 0) return;
    const providedIds = new Set(provided.map(a => a.attributeId));
    const missing = required.filter(r => !providedIds.has(r.id) && (r.parentId == null || providedIds.has(r.parentId)));
    if (missing.length > 0) {
      throw new BadRequestException(`Missing required attributes: [${missing.map(r => r.code).join(', ')}]`);
    }
  }

  private async _assertAttributeHierarchy(provided: Array<{ attributeId: number; value: string }>) {
    if (provided.length === 0) return;
    const providedIds = new Set(provided.map(a => a.attributeId));
    const types = await this.repository.findAttributeTypesByIds([...providedIds]);
    const orphans = types.filter(t => t.parentId != null && !providedIds.has(t.parentId));
    if (orphans.length > 0) {
      throw new BadRequestException(
        `Child attributes require their parent attribute to be set: [${orphans.map(o => o.code).join(', ')}]`,
      );
    }
  }

  private async _createAutoChild(spec: DefaultChildSpec, parentId: number, tx?: Prisma.TransactionClient): Promise<void> {
    const childType = await this.repository.findTypeByCategory(spec.typeCategory, spec.valueType);
    if (!childType) return;
    await this.repository.create({
      description: spec.description,
      typeId: childType.id,
      parentId,
      isLogical: spec.isLogical ?? true,
      iotComponentId: null,
    }, tx);
  }

  private async _assertComponentNotUsed(componentId: number, category: AuenNodeCategory, excludeNodeId?: number) {
    if (!EXCLUSIVE_COMPONENT_CATEGORIES.has(category)) return;
    const existing = await this.repository.findExclusiveNodeByIotComponentId(
      componentId, Array.from(EXCLUSIVE_COMPONENT_CATEGORIES), excludeNodeId,
    );
    if (existing) {
      throw new BadRequestException(
        `IoT component ${componentId} is already linked to node "${existing.code ?? '#' + existing.id}"`,
      );
    }
  }

  private async _assertIotComponentAllowed(typeId: number) {
    const nodeType = await this.repository.findTypeById(typeId);
    const cat = nodeType?.category as AuenNodeCategory;
    if (!CAN_HAVE_COMPONENT.has(cat)) {
      throw new BadRequestException(`Nodes of category "${cat}" cannot be associated to an IoT component`);
    }
  }

  private async _assertParentCanHaveChildren(parentId: number) {
    const parent = await this.repository.findById(parentId);
    if (!parent) throw new BadRequestException(`Parent node ${parentId} not found`);
    const cat = parent.type.category as AuenNodeCategory;
    if (!CAN_HAVE_CHILDREN.has(cat)) {
      throw new BadRequestException(`Nodes of category "${cat}" cannot have children`);
    }
  }
}
