import { afterEach } from "vitest";

/*
 * A test file's tests run one after another without the event loop turning
 * between them, and many here are long, all on the one thread: knitting a
 * jumper, or every size of one, both ways. Meanwhile each of the worker's
 * reports of how they went waits for its answer, and gives up after a
 * minute, failing the run though every test passed. So after each test the
 * loop turns once, past the answers waiting for it (setImmediate runs after
 * them, where a timeout would run before).
 */
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));
