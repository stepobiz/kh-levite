import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

const ATTRIBUTE_TYPE_INCLUDE = { parent: { select: { code: true } } } as const;

@Injectable()
export class AttributeTypeRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.auenAttributeType.findMany({ include: ATTRIBUTE_TYPE_INCLUDE, orderBy: { id: 'asc' } });
  }

  findById(id: number) {
    return this.prisma.auenAttributeType.findUnique({ where: { id }, include: ATTRIBUTE_TYPE_INCLUDE });
  }

  countChildren(id: number) {
    return this.prisma.auenAttributeType.count({ where: { parentId: id } });
  }

  async findAssociatedNodeTypes(attributeId: number) {
    const rows = await this.prisma.auenNodeTypeAttribute.findMany({
      where: { attributeId },
      select: { nodeType: { select: { id: true, name: true } } },
      orderBy: { nodeTypeId: 'asc' },
    });
    return rows.map(r => r.nodeType);
  }

  countNodeValues(attributeId: number) {
    return this.prisma.auenNodeAttribute.count({ where: { attributeId } });
  }

  countNodeTypeAssociationsWithoutParent(attributeId: number, parentId: number) {
    return this.prisma.auenNodeTypeAttribute.count({
      where: { attributeId, nodeType: { nodeTypeAttributes: { none: { attributeId: parentId } } } },
    });
  }

  countNodeValuesWithoutParent(attributeId: number, parentId: number) {
    return this.prisma.auenNodeAttribute.count({
      where: { attributeId, node: { attributes: { none: { attributeId: parentId } } } },
    });
  }

  create(data: Prisma.AuenAttributeTypeCreateInput) {
    return this.prisma.auenAttributeType.create({ data, include: ATTRIBUTE_TYPE_INCLUDE });
  }

  update(id: number, data: Prisma.AuenAttributeTypeUpdateInput) {
    return this.prisma.auenAttributeType.update({ where: { id }, data, include: ATTRIBUTE_TYPE_INCLUDE });
  }

  delete(id: number) {
    return this.prisma.auenAttributeType.delete({ where: { id } });
  }
}
