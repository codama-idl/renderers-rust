import { InjectedValueNode, isNode, Node, VALUE_NODE_KINDS, ValueNode } from '@codama/nodes';

/**
 * Whether a default value is a literal the renderer can write, rather than an `injectedValueNode`
 * resolved from the instruction context, e.g. a PDA bump, which the renderer does not resolve.
 */
export function isLiteralValueNode(node: Node): node is Exclude<ValueNode, InjectedValueNode> {
    return isNode(node, VALUE_NODE_KINDS) && !isNode(node, 'injectedValueNode');
}
