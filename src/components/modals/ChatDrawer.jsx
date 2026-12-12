import React, { useEffect, useRef, useState } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

const QUICK_CALLOUTS = [
  ['🪵 Need Wood!', '🪵 Wood'],
  ['🧟 Zombies incoming!', '🧟 Zombies!'],
  ['🌾 Harvest ready!', '🌾 Ripe'],
  ['👍 Nice shot!', '👍 Nice!'],
];

/**
 * Compact Multiplayer Island Chat & Quick Callouts Drawer.
 */
export function ChatDrawer() {
  const mp = useUISlice('mp');
  const [text, setText] = useState('');
  const logRef = useRef(null);
  const actions = defaultUIStore.actions;

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [mp.chatMessages.length, mp.chatOpen]);

  if (!mp.chatOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    actions.onSendChat?.(clean);
    setText('');
  };

  return (
    <aside id="mp-chat-drawer" className="mp-chat-drawer" aria-label="Multiplayer chat">
      <div className="mp-chat-header">
        <span>💬 Island Chat</span>
        <button
          id="mp-chat-close"
          className="mp-chat-close"
          type="button"
          aria-label="Close chat"
          onClick={() => actions.onSetChatOpen?.(false)}
        >
          ✕
        </button>
      </div>
      <div ref={logRef} id="mp-chat-log" className="mp-chat-log" aria-live="polite">
        {mp.chatMessages.map((msg) => (
          <div key={msg.id} className={`mp-chat-msg${msg.isSystem ? ' is-system' : ''}`}>
            {msg.isSystem ? (
              msg.text
            ) : (
              <>
                <strong style={{ color: msg.color || '#38bdf8' }}>{msg.sender}: </strong>
                <span>{msg.text}</span>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="mp-quick-pills" id="mp-quick-pills">
        {QUICK_CALLOUTS.map(([msgText, label]) => (
          <button
            key={msgText}
            type="button"
            className="mp-quick-btn"
            onClick={() => actions.onSendChat?.(msgText)}
          >
            {label}
          </button>
        ))}
      </div>
      <form id="mp-chat-form" className="mp-chat-form" onSubmit={handleSubmit}>
        <input
          id="mp-chat-input"
          className="save-label-input mp-chat-input"
          type="text"
          maxLength={90}
          value={text}
          placeholder="Type message..."
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="primary-button mp-chat-send">
          Send
        </button>
      </form>
    </aside>
  );
}
