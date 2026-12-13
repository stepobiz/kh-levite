import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AttributeTypeRepository } from './attribute-type.repository';
import { AttributeTypeMapper } from './attribute-type.mapper';
import { AttributeTypeDto } from '../../dto/attribute-type.dto';

@Injectable()
export class AttributeTypeBusiness {
  constructor(private readonly repository: AttributeTypeRepository) {}

  async findAll(): Promise<AttributeTypeDto[]> {
    const list = await this.repository.findAll();
    return list.map(AttributeTypeMapper.toDto);
  }

  async findById(id: number): Promise<AttributeTypeDto> {
    const entity = await this.repository.findById(id);
    if (!entity) throw new NotFoundException(`AttributeType ${id} not found`);
    return AttributeTypeMapper.toDto(entity);
  }

  async create(dto: AttributeTypeDto): Promise<AttributeTypeDto> {
    this._assertSelectValid(dto);
    await this._assertParentValid(undefined, dto.parentId);
    const entity = await this.repository.create(AttributeTypeMapper.toCreateInput(dto));
    return AttributeTypeMapper.toDto(entity);
  }

  async update(id: number, dto: AttributeTypeDto): Promise<AttributeTypeDto> {
    const existing = await this.findById(id);
    this._assertSelectValid(dto);
    if (dto.parentId !== undefined && dto.parentId !== existing.parentId) {
      await this._assertParentValid(id, dto.parentId);
    }
    const entity = await this.repository.update(id, AttributeTypeMapper.toUpdateInput(dto));
    return AttributeTypeMapper.toDto(entity);
  }

  async delete(id: number): Promise<void> {
    await this.findById(id);
    if (await this.repository.countChildren(id) > 0) {
      throw new BadRequestException(`AttributeType ${id} has child attributes: delete or detach them first`);
    }
    const nodeTypes = await this.repository.findAssociatedNodeTypes(id);
    if (nodeTypes.length > 0) {
      const list = nodeTypes.map(nt => `"${nt.name}" (id ${nt.id})`).join(', ');
      throw new BadRequestException(`AttributeType ${id} is associated to node types [${list}]: remove the associations first`);
    }
    const nodeCount = await this.repository.countNodeValues(id);
    if (nodeCount > 0) {
      throw new BadRequestException(`AttributeType ${id} has values on ${nodeCount} node(s): remove them first`);
    }
    await this.repository.delete(id);
  }

  private async _assertParentValid(id: number | undefined, parentId: number | null | undefined): Promise<void> {
    if (parentId === undefined || parentId === null) return;
    if (!Number.isInteger(parentId)) {
      throw new BadRequestException('parentId must be an integer or null');
    }
    if (id !== undefined && parentId === id) {
      throw new BadRequestException('An attribute type cannot be parent of itself');
    }
    const parent = await this.repository.findById(parentId);
    if (!parent) {
      throw new BadRequestException(`Parent attribute type ${parentId} not found`);
    }
    if (parent.parentId != null) {
      throw new BadRequestException(`Attribute type "${parent.code}" is a child attribute and cannot be a parent (one level only)`);
    }
    if (id === undefined) return;
    if (await this.repository.countChildren(id) > 0) {
      throw new BadRequestException(`AttributeType ${id} has child attributes and cannot become a child (one level only)`);
    }
    if (await this.repository.countNodeTypeAssociationsWithoutParent(id, parentId) > 0) {
      throw new BadRequestException(`AttributeType ${id} is associated to node types that do not have parent attribute "${parent.code}"`);
    }
    if (await this.repository.countNodeValuesWithoutParent(id, parentId) > 0) {
      throw new BadRequestException(`AttributeType ${id} has values on nodes that do not have parent attribute "${parent.code}"`);
    }
  }

  private _assertSelectValid(dto: Partial<AttributeTypeDto>): void {
    if (dto.dataType !== 'select') return;
    let parsed: { value: string; label: string }[];
    try {
      parsed = JSON.parse(dto.options ?? '');
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error();
    } catch {
      throw new BadRequestException('options must be a non-empty JSON array for select type');
    }
    // No value validation here — attribute values are validated on node.business
    void parsed;
  }
}
