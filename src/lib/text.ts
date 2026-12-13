/**
 * Small text helpers shared by the commentary generators.
 */

/**
 * The possessive form of a name.
 *
 * Team names ending in s are common in every sport this app scores — Patna Pirates, Bengal Warriors,
 * Railways — and a naive `${name}'s` turns them into "Patna Pirates's raider". Commentary is the one
 * place in the app a reader judges by how it sounds, so this is worth getting right.
 */
export const possessive = (name: string): string => (/s$/i.test(name) ? `${name}'` : `${name}'s`);
