import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ConversationHeader } from '@/features/chat/components/ConversationHeader';
import { ConversationInspector } from '@/features/chat/components/ConversationInspector';
import { DEMO_WORKSPACE_STATE } from '@/store/initial-state';

describe('direct chat header and inspector', () => {
  const me = DEMO_WORKSPACE_STATE.users.find((u) => u.id === DEMO_WORKSPACE_STATE.meId)!;
  const peer = DEMO_WORKSPACE_STATE.users.find((u) => u.id !== DEMO_WORKSPACE_STATE.meId)!;
  const dm = {
    ...DEMO_WORKSPACE_STATE.conversations[0]!,
    kind: 'direct' as const,
    title: peer.fullName,
    memberIds: [me.id, peer.id],
    projectId: undefined,
    archived: false,
  };
  const group = {
    ...DEMO_WORKSPACE_STATE.conversations[0]!,
    kind: 'group' as const,
    title: 'تیم محصول',
    memberIds: [me.id, peer.id],
    projectId: undefined,
    archived: false,
  };

  it('shows only the peer avatar in direct conversation header', () => {
    const timeline = {
      members: [me, peer],
      searchOpen: false,
      setSearchOpen: () => undefined,
      inChatQuery: '',
      setInChatQuery: () => undefined,
      visibleThread: [],
    } as never;

    const dmHtml = renderToStaticMarkup(
      createElement(ConversationHeader, {
        conversation: dm,
        currentUserId: me.id,
        onOpenDetails: () => undefined,
        onBack: undefined,
        timeline,
      }),
    );
    expect(dmHtml).toContain(peer.initials);
    expect(dmHtml).not.toContain(me.initials);

    const groupHtml = renderToStaticMarkup(
      createElement(ConversationHeader, {
        conversation: group,
        currentUserId: me.id,
        onOpenDetails: () => undefined,
        onBack: undefined,
        timeline,
      }),
    );
    expect(groupHtml).toContain(peer.initials);
    expect(groupHtml).toContain(me.initials);
  });

  it('hides the Add Member button in direct chat inspector while keeping it for groups', () => {
    const dmHtml = renderToStaticMarkup(
      createElement(ConversationInspector, {
        conversation: dm,
        messages: [],
        muted: false,
        pinned: false,
        onTogglePin: () => undefined,
        onToggleMute: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(dmHtml).not.toContain('افزودن عضو');

    const groupHtml = renderToStaticMarkup(
      createElement(ConversationInspector, {
        conversation: group,
        messages: [],
        muted: false,
        pinned: false,
        onTogglePin: () => undefined,
        onToggleMute: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(groupHtml).toContain('افزودن عضو');
  });
});
