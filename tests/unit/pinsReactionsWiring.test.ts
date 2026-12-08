import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { reuseUnchanged } from '../../src/utils/messages.ts';
import { MAX_REACTION_LENGTH } from '../../src/utils/reactions.ts';
import { MAX_PINS } from '../../src/utils/pins.ts';

// Pins and reactions touch the rules, the service, the hold menu, the bubble and the chat screen. These checks read the files
// so a later change that unplugs one of them (or lets the rules and the app disagree) is noticed.

const read = (path: string) => readFileSync(path, 'utf8');
const rules = read('firestore.rules');
const service = read('src/services/chatService.ts');
const sheet = read('src/components/chat/MessageActionSheet.tsx');
const bubble = read('src/components/chat/MessageBubble.tsx');
const screen = read('src/app/chat/[id].tsx');
const panel = read('src/components/chat/ReactionPanel.tsx');
const bar = read('src/components/chat/PinnedBar.tsx');
const hook = read('src/hooks/usePinnedMessages.ts');

describe('security rules', () => {
  it('limit the pinned list to the same number the app uses', () => {
    assert.match(rules, new RegExp(`request\\.resource\\.data\\.pinned\\.size\\(\\) <= ${MAX_PINS}\\b`));
    assert.match(rules, /request\.resource\.data\.pinned is list/);
  });
  it('let a member change only their own reaction, up to the same length the app uses', () => {
    assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['reactions'\]\)/);
    assert.match(rules, /\.hasOnly\(\[request\.auth\.uid\]\)/);
    assert.match(rules, new RegExp(`reactions\\[request\\.auth\\.uid\\]\\.size\\(\\) <= ${MAX_REACTION_LENGTH}\\b`));
    assert.match(rules, /reactions\[request\.auth\.uid\] is string/);
  });
});

describe('chat service', () => {
  it('pins and unpins with arrayUnion and arrayRemove on the conversation', () => {
    assert.match(service, /export function pinMessage[\s\S]*?pinned: arrayUnion\(messageId\)/);
    assert.match(service, /export function unpinMessage[\s\S]*?pinned: arrayRemove\(messageId\)/);
  });
  it('writes a reaction as the sender\'s own key, and removes it with deleteField', () => {
    assert.match(service, /export function setReaction[\s\S]*?\[`reactions\.\$\{uid\}`\]: emoji \?\? deleteField\(\)/);
  });
  it('unpins in the same write when a pinned message is deleted for everyone', () => {
    assert.match(service, /export function deleteMessageForEveryone\([^)]*wasPinned = false/);
    assert.match(service, /writeBatch\(db\)[\s\S]*?pinned: arrayRemove\(messageId\)/);
  });
});

describe('the hold menu', () => {
  it('shows the reaction panel and offers Pin or Unpin', () => {
    assert.match(sheet, /<ReactionPanel/);
    assert.match(sheet, /id: 'pin' as const/);
    assert.match(sheet, /id: 'unpin' as const/);
    assert.match(sheet, /canPinMessage\(message\)/);
  });
  it('keeps its own opening animation, with no pop-up added by the panel or the strip', () => {
    assert.match(sheet, /useModalAnimation\('fade'\)/);
    assert.match(sheet, /animationType=\{modalAnimation\}/);
    for (const [name, source] of [['ReactionPanel', panel], ['PinnedBar', bar]] as const) {
      assert.doesNotMatch(source, /<Modal\b/, `${name} must not open a Modal of its own`);
    }
  });
  it('has a browser version that was left as it was', () => {
    const web = read('src/components/chat/MessageActionSheet.web.tsx');
    assert.doesNotMatch(web, /ReactionPanel|'pin'|'unpin'/);
  });
});

describe('the bubble', () => {
  it('draws a chip per reaction and a pin mark', () => {
    assert.match(bubble, /summarizeReactions\(message\.reactions, myUid\)/);
    assert.match(bubble, /onReact\?\.\(message, summary\.emoji\)/);
    assert.match(bubble, /name="pin"/);
  });
  it('shows no chips on a deleted message', () => {
    assert.match(bubble, /deleted \? \[\] : summarizeReactions/);
  });
});

describe('the chat screen', () => {
  it('reads the pinned messages and shows the strip', () => {
    assert.match(screen, /usePinnedMessages\(conversationId, pinnedIds, myUid\)/);
    assert.match(screen, /<PinnedBar /);
  });
  it('checks the limit before pinning, and unpins', () => {
    assert.match(screen, /checkPin\(pinnedIds, message\)/);
    assert.match(screen, /chat\.pinMessage\(conversationId, message\.id\)/);
    assert.match(screen, /chat\.unpinMessage\(conversationId, message\.id\)/);
  });
  it('passes the pin to deleteMessageForEveryone', () => {
    assert.match(screen, /chat\.deleteMessageForEveryone\(conversationId, message\.id, pinnedSet\.has\(message\.id\)\)/);
  });
  it('sends reactions through nextReaction, from the menu and from the chips', () => {
    assert.match(screen, /nextReaction\(message\.reactions\?\.\[myUid\], emoji\)/);
    assert.match(screen, /onReact=\{handleSheetReact\}/);
    assert.match(screen, /onReact=\{handleReact\}/);
  });
  it('listens to at most the pinned ids, one by one', () => {
    assert.match(hook, /onSnapshot\(\s*doc\(db, 'conversations', conversationId, 'messages', id\)/);
  });
});

describe('the browser version', () => {
  it('is untouched', () => {
    const web = read('src/app/chat/[id].web.tsx');
    assert.doesNotMatch(web, /PinnedBar|usePinnedMessages|ReactionPanel|pinMessage|setReaction/);
    assert.doesNotMatch(read('src/components/chat/MessageBubble.web.tsx'), /reactions/);
  });
});

describe('message list reuse', () => {
  const base = { id: 'm', type: 'text', text: 'hi', senderId: 'a', senderUsername: 'a', deletedFor: [], deletedForEveryone: false, createdAt: null, pending: false };
  it('redraws a message when someone reacts to it', () => {
    const before = [{ ...base }] as never[];
    const after = [{ ...base, reactions: { b: '👍' } }] as never[];
    assert.equal(reuseUnchanged(before, after)[0], after[0]);
  });
  it('keeps the same object when the reactions are the same', () => {
    const before = [{ ...base, reactions: { b: '👍' } }] as never[];
    const after = [{ ...base, reactions: { b: '👍' } }] as never[];
    assert.equal(reuseUnchanged(before, after), before);
  });
});
