import { AuenNode } from '@prisma/client';
import { AuenNodeWithAttributes } from './node-strategy.interface';

const DELAY_FROM_CHILD = 'delay_from_child';
const DELAY_FROM_CHILD_DIRECTION = 'delay_from_child_direction';
const DELAY_FROM_CHILD_REFERENCE = 'delay_from_child_reference';
const EVALUATE_ON_DESIRED = 'evaluate_on_desired';

function _attributeValue(node: AuenNodeWithAttributes, code: string): string | undefined {
  return node.attributes.find(a => a.attribute.code === code)?.value;
}

function _directionMatches(node: AuenNodeWithAttributes): boolean {
  const isBoolean = node.desiredValue === '1' || node.desiredValue === '0';
  if (!isBoolean) return true;
  const direction = _attributeValue(node, DELAY_FROM_CHILD_DIRECTION);
  if (direction === 'on') return node.desiredValue === '1';
  if (direction === 'off') return node.desiredValue === '0';
  return true;
}

function _isTrue(value: string | undefined): boolean {
  return value === '1' || value?.toLowerCase() === 'true';
}

/**
 * Value of the child (or proxy source) the node reads to compute its own desired value.
 * It is the child's desired value when evaluate_on_desired is true (independent of any delay)
 * or when delay_from_child_reference is "desired" (child of delay_from_child): the node then
 * follows the child's intention, so its own delay timer starts as soon as the child wants to
 * change, without waiting for the child's own delay. Otherwise it is the child's actual value.
 */
export function referenceValue(node: AuenNodeWithAttributes, source: AuenNode): string {
  const useDesired = _isTrue(_attributeValue(node, EVALUATE_ON_DESIRED))
    || _attributeValue(node, DELAY_FROM_CHILD_REFERENCE) === 'desired';
  return useDesired ? source.desiredValue : source.actualValue;
}

/** updateActual for strategies supporting delay_from_child: undefined while the delay is still running. */
export function actualAfterDelay(node: AuenNodeWithAttributes): string | undefined {
  const delaySeconds = parseInt(_attributeValue(node, DELAY_FROM_CHILD) ?? '');
  if (isNaN(delaySeconds) || delaySeconds <= 0 || !node.desiredValueUpdatedAt) return node.desiredValue;
  if (!_directionMatches(node)) return node.desiredValue;
  const elapsed = Date.now() - new Date(node.desiredValueUpdatedAt).getTime();
  return elapsed < delaySeconds * 1000 ? undefined : node.desiredValue;
}
