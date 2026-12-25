import { describe, expect, it } from 'vitest';
import { CHAT_IDLE_S, chatIsIdle, chatLineWeight, engageChat, newChatIdle, noteChatLine, tickChatIdle } from '../src/ui/chatidle';

describe('chat idle state', () => {
  it('fades after a quiet spell and wakes on a new line', () => {
    const s = newChatIdle();
    tickChatIdle(s, CHAT_IDLE_S - 1);
    expect(chatIsIdle(s)).toBe(false);
    tickChatIdle(s, 2);
    expect(chatIsIdle(s)).toBe(true);
    noteChatLine(s, 'chatter');
    expect(chatIsIdle(s)).toBe(true);
    noteChatLine(s, 'wake');
    expect(chatIsIdle(s)).toBe(false);
  });
  it('stays awake while hovered or typing', () => {
    const s = newChatIdle();
    s.hover = true;
    tickChatIdle(s, 100);
    expect(chatIsIdle(s)).toBe(false);
    s.hover = false;
    s.focus = true;
    tickChatIdle(s, 100);
    expect(chatIsIdle(s)).toBe(false);
  });
  it('never fades over an unread party line or whisper until the player looks', () => {
    const s = newChatIdle();
    noteChatLine(s, 'important');
    noteChatLine(s, 'important');
    tickChatIdle(s, 1000);
    expect(chatIsIdle(s)).toBe(false);
    expect(s.unread).toBe(2);
    engageChat(s);
    expect(s.unread).toBe(0);
    tickChatIdle(s, CHAT_IDLE_S);
    expect(chatIsIdle(s)).toBe(true);
  });
  it('does not count lines seen while hovering', () => {
    const s = newChatIdle();
    s.hover = true;
    noteChatLine(s, 'important');
    expect(s.unread).toBe(0);
    s.hover = false;
    noteChatLine(s, 'important');
    expect(s.unread).toBe(1);
  });
  it('weighs lines by kind', () => {
    expect(chatLineWeight('world', false)).toBe('chatter');
    expect(chatLineWeight('trade', false)).toBe('chatter');
    expect(chatLineWeight('event', false)).toBe('chatter');
    expect(chatLineWeight('me', true)).toBe('wake');
    expect(chatLineWeight('whisper', true, true)).toBe('wake');
    expect(chatLineWeight('whisper', false)).toBe('important');
    expect(chatLineWeight('party', false)).toBe('important');
    expect(chatLineWeight('party', true)).toBe('wake');
  });
});
