import { describe, expect, it, vi } from 'vitest';
import { createProjectWorkflow } from '../../src/modules/work/board.service.js';
import { ApiError } from '../../src/platform/http/api-error.js';

function mockTx() {
  const insertedColumns: Array<{ title?: string; isBuiltin?: boolean }> = [];
  const tx = {
    insert: vi.fn(() => ({
      values: vi.fn((rows: unknown) => {
        if (Array.isArray(rows)) {
          insertedColumns.push(...(rows as Array<{ title?: string; isBuiltin?: boolean }>));
          return Promise.resolve();
        }
        return {
          returning: vi.fn().mockResolvedValue([{ id: 'wf-1' }]),
        };
      }),
    })),
  };
  return { tx: tx as never, insertedColumns };
}

describe('createProjectWorkflow with template columns', () => {
  it('inserts custom columns in order with fractional positions when columns are provided', async () => {
    const { tx, insertedColumns } = mockTx();
    const workflowId = await createProjectWorkflow(tx, 'ws-1', 'TPL', [
      { title: '  برای انجام ', tone: 'gray', status: 'todo' },
      { title: 'در حال انجام', tone: 'blue', status: 'in-progress' },
      { title: 'انجام شده', tone: 'green', status: 'done' },
    ]);
    expect(workflowId).toBe('wf-1');
    expect(insertedColumns).toHaveLength(3);
    expect(insertedColumns.map((c) => c.title)).toEqual(['برای انجام', 'در حال انجام', 'انجام شده']);
    expect(insertedColumns.every((c) => c.isBuiltin === false)).toBe(true);
  });

  it('rejects duplicate column titles in createProjectWorkflow', async () => {
    const { tx } = mockTx();
    await expect(
      createProjectWorkflow(tx, 'ws-1', 'TPL', [{ title: 'ستون اول' }, { title: ' ستون   اول ' }]),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('falls back to the four built-in columns when columns are omitted', async () => {
    const { tx, insertedColumns } = mockTx();
    await createProjectWorkflow(tx, 'ws-1', 'TPL');
    expect(insertedColumns).toHaveLength(4);
    expect(insertedColumns.every((c) => c.isBuiltin === true)).toBe(true);
  });
});
