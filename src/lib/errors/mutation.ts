/**
 * The one error class the store knows how to turn into a message on screen.
 *
 * `collection.update` catches this and returns its text for the scorer to read; anything else it
 * rethrows, which in a React event handler means the tap is simply swallowed. So every sport's
 * refusal — a shirt already taken, a substitution with no subs left — has to arrive as one of these
 * or the scorer taps again and again, told nothing.
 */
export class MutationError extends Error {}
