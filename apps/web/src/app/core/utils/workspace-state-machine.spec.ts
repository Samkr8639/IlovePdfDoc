import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WorkspaceStateMachine } from './workspace-state-machine';

describe('WorkspaceStateMachine', () => {
  const layoutMock = {
    hideFooter: vi.fn(),
    showFooter: vi.fn()
  };

  let revokeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    layoutMock.hideFooter.mockClear();
    layoutMock.showFooter.mockClear();
    revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    revokeSpy.mockRestore();
  });

  it('starts in upload state and supports organize -> processing -> completed', () => {
    const sm = new WorkspaceStateMachine(layoutMock);
    expect(sm.currentState()).toBe('upload');
    expect(sm.isProcessing()).toBe(false);

    sm.enterOrganize();
    expect(sm.currentState()).toBe('organize');
    expect(layoutMock.hideFooter).toHaveBeenCalledTimes(1);

    sm.isSidePanelOpen.set(true);
    const run = sm.beginRun();
    expect(run).not.toBeNull();
    expect(sm.currentState()).toBe('processing');
    expect(sm.isProcessing()).toBe(true);
    expect(sm.isSidePanelOpen()).toBe(false);

    expect(sm.completeRun(run!.runId)).toBe(true);
    expect(sm.currentState()).toBe('completed');
    expect(sm.isProcessing()).toBe(false);
    expect(layoutMock.showFooter).toHaveBeenCalledTimes(1);
  });

  it('prevents concurrent runs via beginRun() returning null', () => {
    const sm = new WorkspaceStateMachine(layoutMock);
    const first = sm.beginRun();
    expect(first).not.toBeNull();
    expect(sm.beginRun()).toBeNull();
  });

  it('does not deadlock when reset() is called mid-flight and ignores late fail/complete callbacks', () => {
    const sm = new WorkspaceStateMachine(layoutMock);
    sm.enterOrganize();
    const run = sm.beginRun()!;
    expect(run.signal.aborted).toBe(false);

    const onClear = vi.fn();
    sm.reset(onClear);

    expect(run.signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(sm.currentState()).toBe('upload');
    expect(sm.isProcessing()).toBe(false);
    expect(layoutMock.showFooter).toHaveBeenCalled();

    // Late completion or failure from the reset run must be rejected cleanly
    expect(sm.completeRun(run.runId)).toBe(false);
    expect(sm.failRun(run.runId, 'organize')).toBe(false);
    expect(sm.currentState()).toBe('upload');
    expect(sm.isProcessing()).toBe(false);

    // Subsequent runs can start normally
    expect(sm.beginRun()).not.toBeNull();
  });

  it('tracks and revokes blob ObjectURLs on reset and destroy', () => {
    const sm = new WorkspaceStateMachine(layoutMock);
    sm.trackUrl('blob:http://localhost/1');
    sm.trackUrl('https://example.com/not-a-blob');

    sm.reset();
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:http://localhost/1');

    sm.trackUrl('blob:http://localhost/2');
    sm.destroy();
    expect(revokeSpy).toHaveBeenCalledTimes(2);
    expect(revokeSpy).toHaveBeenCalledWith('blob:http://localhost/2');
  });

  it('invalidates async generation tokens across reset and destroy', () => {
    const sm = new WorkspaceStateMachine(layoutMock);
    const g1 = sm.generation;
    expect(sm.isGeneration(g1)).toBe(true);

    sm.reset();
    expect(sm.isGeneration(g1)).toBe(false);
  });
});
