'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
} from 'react';
import type { Conversation, ProfileSettings, TaskDraft, User, Workspace } from '@taskin/contracts';
import { profileNameError } from '@/features/account/lib/profile-name';
import { IS_LIVE } from '@/lib/data-source';
import {
  workspaceReducer,
  type ProjectDraft,
  type TaskPatch,
  type WorkspaceAction,
  type WorkspaceState,
} from '@/store/workspace-reducer';
import { nextLocalId } from '@/store/ids';
import { INITIAL_WORKSPACE_STATE } from '@/store/initial-state';
import { setDirectory } from '@/store/directory';
import { LiveStore, type LiveStatus } from '@/store/live/live-store';
import { LiveGate } from '@/features/auth/components/LiveGate';
import { useIsomorphicLayoutEffect } from '@/hooks/useIsomorphicLayoutEffect';
import { operationConfirmation, type ConfirmedOperation } from '@/store/confirmed-operation';

interface OperationToast {
  readonly id: number;
  readonly text: string;
  readonly workspaceId: string;
  readonly userId: string;
}

interface WorkspaceContextValue {
  readonly state: WorkspaceState;
  readonly dispatch: Dispatch<WorkspaceAction>;
  readonly createTask: (draft: TaskDraft, files?: readonly File[], commandId?: string) => Promise<string>;
  readonly saveTask: (taskId: string, patch: TaskPatch, columnId?: string) => Promise<void>;
  readonly createProject: (draft: ProjectDraft, commandId: string) => Promise<string>;
  readonly saveProfile: (
    fullName: string,
    profile: ProfileSettings,
    details?: {
      readonly email?: string | null;
      readonly department?: import('@taskin/contracts').DepartmentId;
    },
  ) => Promise<void>;
  readonly saveNote: (noteId: string) => Promise<void>;
  readonly confirmOperation: (operation: ConfirmedOperation, commandId?: string) => Promise<void>;
  readonly operationToast: OperationToast | null;
  readonly dismissOperationToast: (id: number) => void;
  readonly currentUser: User;
  readonly activeWorkspace: Workspace;
  /** True when the signed-in member is the active workspace's Owner. */
  readonly isWorkspaceOwner: boolean;
  readonly conversations: readonly Conversation[];
  /** Unread count with local "mark as read" applied on top of the seed value. */
  readonly unreadFor: (conversationId: string) => number;
  readonly isPinned: (conversationId: string) => boolean;
  readonly isMuted: (conversationId: string) => boolean;
  readonly totalUnread: number;
  readonly unreadNotifications: number;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

/** The API connection, for the few screens that talk to it directly (sign-in, typing). `null` in demo mode. */
const LiveContext = createContext<{ readonly store: LiveStore; readonly status: LiveStatus } | null>(null);

let liveStore: LiveStore | null = null;

/**
 * Single stateful container for the workspace. Every presentation component below this point
 * is pure: it receives data and callbacks and owns no domain state of its own.
 *
 * Every change goes through `dispatch`: the reducer applies it at once, and with the API as the
 * data source (`NEXT_PUBLIC_DATA_SOURCE=api`) the live store then sends it to the server and feeds
 * the server's answers and everyone else's changes back in as `sync/*` actions.
 */
export function WorkspaceProvider({ children }: { readonly children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(INITIAL_WORKSPACE_STATE);
  const [toast, setToast] = useState<OperationToast | null>(null);
  const toastId = useRef(0);
  // The latest state, updated synchronously, so consecutive dispatches in one event build on each
  // other and the live store sees exactly the states before and after each action.
  const stateRef = useRef(state);

  const apply = useCallback((action: WorkspaceAction): { prev: WorkspaceState; next: WorkspaceState } => {
    const prev = stateRef.current;
    const next = workspaceReducer(prev, action);
    stateRef.current = next;
    if (next !== prev) setState(next);
    return { prev, next };
  }, []);

  const live = useMemo(() => {
    if (!IS_LIVE) return null;
    liveStore ??= new LiveStore();
    return liveStore;
  }, []);

  // Before any effect runs, so the store never reads a render React discarded (StrictMode).
  useIsomorphicLayoutEffect(() => {
    live?.attach(
      () => stateRef.current,
      (action) => void apply(action),
    );
  }, [live, apply]);

  const dispatch = useCallback<Dispatch<WorkspaceAction>>(
    (action) => {
      const { prev, next } = apply(action);
      live?.effect(action, prev, next);
      if (!live && prev !== next) {
        const text =
          action.type === 'set-task-completed'
            ? action.completed
              ? 'وظیفه انجام شد.'
              : 'وظیفه دوباره باز شد.'
            : action.type === 'move-task' || action.type === 'move-task-to-column'
              ? 'وظیفه منتقل شد.'
              : null;
        if (text)
          setToast({ id: ++toastId.current, text, workspaceId: next.activeWorkspaceId, userId: next.meId });
      }
    },
    [apply, live],
  );

  const showOperationToast = useCallback((text: string) => {
    const { activeWorkspaceId, meId } = stateRef.current;
    setToast({ id: ++toastId.current, text, workspaceId: activeWorkspaceId, userId: meId });
  }, []);

  const dismissOperationToast = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);

  const confirmOperation = useCallback(
    async (operation: ConfirmedOperation, commandId?: string) => {
      const before = stateRef.current;
      const text = operationConfirmation(operation, before);
      if (live) await live.confirmOperation(operation, commandId);
      else {
        const { prev, next } = apply(operation);
        if (prev === next) return;
      }
      const current = stateRef.current;
      if (current.activeWorkspaceId !== before.activeWorkspaceId || current.meId !== before.meId) {
        throw new Error('The workspace changed');
      }
      if (text) showOperationToast(text);
    },
    [apply, live, showOperationToast],
  );

  const createTask = useCallback(
    async (draft: TaskDraft, files: readonly File[] = [], commandId?: string) => {
      const previousInspector = stateRef.current.inspector;
      const { prev, next } = apply({ type: 'create-task', draft, authorId: stateRef.current.meId });
      const localId = next.tasks.find((task) => !prev.tasks.some((entry) => entry.id === task.id))?.id;
      if (!localId) throw new Error('Task was not created');
      // The composer owns focus until server confirmation; do not open a second modal underneath it.
      apply({ type: 'sync/merge', patch: { inspector: previousInspector, announcement: prev.announcement } });
      const id = live ? await live.createTask(draft, prev, next, files, commandId) : localId;
      if (!live && files.length) {
        dispatch({
          type: 'attach-task-files',
          taskId: id,
          authorId: stateRef.current.meId,
          files: files.map((file, index) => ({
            attachmentId: `${id}-file-${index}`,
            file,
            name: file.name,
            previewUrl: URL.createObjectURL(file),
          })),
        });
      }
      apply({ type: 'open-task', taskId: id });
      showOperationToast(`وظیفه «${draft.title}» با موفقیت ایجاد شد.`);
      return id;
    },
    [apply, dispatch, live, showOperationToast],
  );

  const saveTask = useCallback(
    async (taskId: string, patch: TaskPatch, columnId?: string) => {
      if (live) {
        if (Object.keys(patch).length) await live.saveTask(taskId, patch);
        if (columnId !== undefined) await live.saveTaskColumn(taskId, columnId);
      } else {
        apply({ type: 'patch-task', taskId, patch });
        if (columnId !== undefined) apply({ type: 'move-task-to-column', taskId, columnId });
      }
      showOperationToast('تغییرات وظیفه ذخیره شد.');
    },
    [apply, live, showOperationToast],
  );

  const createProject = useCallback(
    async (draft: ProjectDraft, commandId: string) => {
      // Await the transaction before closing the form or allowing work on its new board.
      const id = live ? await live.createProject(draft, commandId) : nextLocalId('project');
      if (!live) apply({ type: 'create-project', projectId: id, draft, ownerId: stateRef.current.meId });
      apply({ type: 'set-project-filter', projectId: id });
      apply({ type: 'sync/merge', patch: { announcement: `پروژه «${draft.name}» ایجاد شد.` } });
      return id;
    },
    [apply, live],
  );

  const saveProfile = useCallback(
    async (
      fullName: string,
      profile: ProfileSettings,
      details?: {
        readonly email?: string | null;
        readonly department?: import('@taskin/contracts').DepartmentId;
      },
    ) => {
      const error = profileNameError(fullName);
      if (error) throw new Error(error);
      if (live) await live.saveProfile(fullName.trim(), profile, details);
      else {
        apply({
          type: 'update-display-name',
          fullName,
          ...(details?.email !== undefined ? { email: details.email } : {}),
          ...(details?.department !== undefined ? { department: details.department } : {}),
        });
        apply({ type: 'sync/merge', patch: { profile } });
      }
      showOperationToast('پروفایل شما به‌روزرسانی شد.');
    },
    [apply, live, showOperationToast],
  );

  const saveNote = useCallback(
    async (noteId: string) => {
      if (live) await live.flushNote(noteId);
    },
    [live],
  );

  const operationToast =
    toast?.workspaceId === state.activeWorkspaceId && toast.userId === state.meId ? toast : null;

  const liveStatus = useSyncExternalStore(
    useCallback((listener: () => void) => live?.subscribe(listener) ?? (() => undefined), [live]),
    () => live?.current ?? DEMO_STATUS,
    () => SERVER_STATUS,
  );

  useEffect(() => {
    void live?.start();
  }, [live]);

  // Demo only: scheduled messages go out when their time comes (in the live app the server's
  // worker sends them). Checked every second, and only while something is waiting.
  const waiting = state.scheduledMessages.length > 0;
  useEffect(() => {
    if (live || !waiting) return;
    const timer = window.setInterval(
      () => dispatch({ type: 'deliver-due-scheduled', now: new Date().toISOString() }),
      1_000,
    );
    return () => window.clearInterval(timer);
  }, [live, waiting, dispatch]);

  // Lookups by id (`userById`, `projectById`) read the directory; keep it equal to the state.
  setDirectory(state.users, state.projects, state.formerUsers, state.departments);

  const unreadFor = useCallback(
    (conversationId: string) => state.unreadByConversation[conversationId] ?? 0,
    [state.unreadByConversation],
  );

  const isPinned = useCallback(
    (conversationId: string) => state.pinnedConversationIds.includes(conversationId),
    [state.pinnedConversationIds],
  );

  const isMuted = useCallback(
    (conversationId: string) => state.mutedConversationIds.includes(conversationId),
    [state.mutedConversationIds],
  );

  const totalUnread = useMemo(
    () => Object.values(state.unreadByConversation).reduce((sum, count) => sum + count, 0),
    [state.unreadByConversation],
  );

  const unreadNotifications = useMemo(
    () => state.notifications.filter((notification) => !notification.read).length,
    [state.notifications],
  );

  // Every account display reads the same directory entry, updated after profile confirmation.
  const me = state.users.find((user) => user.id === state.meId);
  const currentUser = useMemo<User | undefined>(
    () => (me ? { ...me, presence: state.profile.presence } : undefined),
    [me, state.profile.presence],
  );

  const activeWorkspace = state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId);

  const value = useMemo<WorkspaceContextValue | null>(
    () =>
      currentUser && activeWorkspace
        ? {
            state,
            dispatch,
            createTask,
            saveTask,
            createProject,
            saveProfile,
            saveNote,
            confirmOperation,
            operationToast,
            dismissOperationToast,
            currentUser,
            activeWorkspace,
            isWorkspaceOwner: activeWorkspace.ownerId === currentUser.id,
            conversations: state.conversations,
            unreadFor,
            isPinned,
            isMuted,
            totalUnread,
            unreadNotifications,
          }
        : null,
    [
      state,
      dispatch,
      createTask,
      saveTask,
      createProject,
      saveProfile,
      saveNote,
      confirmOperation,
      operationToast,
      dismissOperationToast,
      currentUser,
      activeWorkspace,
      unreadFor,
      isPinned,
      isMuted,
      totalUnread,
      unreadNotifications,
    ],
  );

  const liveValue = useMemo(() => (live ? { store: live, status: liveStatus } : null), [live, liveStatus]);

  if (live && liveValue) {
    return (
      <LiveContext.Provider value={liveValue}>
        <LiveGate status={liveStatus} store={live} ready={value !== null}>
          {value ? <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider> : null}
        </LiveGate>
      </LiveContext.Provider>
    );
  }

  // The demo workspace always has a member and an active workspace.
  if (!value) throw new Error('The demo workspace is missing its member or active workspace.');
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

const DEMO_STATUS: LiveStatus = {
  phase: 'ready',
  connection: 'online',
  user: null,
  toast: null,
  broadcasts: [],
};
/** What the server renders: the live app always starts by restoring the session in the browser. */
const SERVER_STATUS: LiveStatus = {
  phase: 'restoring',
  connection: 'offline',
  user: null,
  toast: null,
  broadcasts: [],
};

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used inside <WorkspaceProvider>.');
  return context;
}

/** The API connection, or `null` with the demo workspace. */
export function useLive(): { readonly store: LiveStore; readonly status: LiveStatus } | null {
  return useContext(LiveContext);
}
