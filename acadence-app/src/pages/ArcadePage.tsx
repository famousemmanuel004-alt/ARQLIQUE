import { useEffect, useRef, useState } from "react";
import {
ArrowDown,
ArrowRight,
AudioLines,
BookOpen,
Bot,
Check,
CircleStop,
Copy,
GraduationCap,
Headphones,
LoaderCircle,
MessageSquare,
Pause,
Play,
Plus,
Send,
Sparkles,
SquarePen,
Volume2,
VolumeX,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api/client";
import "./arcade.css";
import { useArcadeScreen } from "../arcade/context/ArcadeScreenContext";

import {
  buildArcadeContext,
} from "../arcade/context/ArcadeContextEngine";
type Message = {
id: string;
role: "user" | "assistant";
content: string;
};

type ArcadeResponse = {
success: boolean;
data: {
conversation_id: string;
reply: string;
provider?: string;
model?: string;
};
};

const quickActions = [
{
icon: BookOpen,
title: "Explain a topic",
description: "Understand something new",
prompt: "Explain a topic clearly, using simple language and examples.",
},
{
icon: SquarePen,
title: "Help me write",
description: "Improve or organise my writing",
prompt: "Help me plan and improve a piece of writing.",
},
{
icon: GraduationCap,
title: "Study with me",
description: "Learn step by step",
prompt: "Help me study a topic step by step, with explanations and examples.",
},
{
icon: Sparkles,
title: "Explore an idea",
description: "Think through something",
prompt: "Help me explore an idea, consider different perspectives, and identify useful next steps.",
},
];

export default function ArcadePage() {
const [messages, setMessages] = useState<Message[]>([]);
const [input, setInput] = useState("");
const [institutionId, setInstitutionId] = useState("");
const [conversationId, setConversationId] = useState("");
const [loading, setLoading] = useState(false);
const [error, setError] = useState("");
const [copiedMessageId, setCopiedMessageId] = useState("");
const [readingSpeed, setReadingSpeed] = useState(1);
const [reading, setReading] = useState(false);
const [paused, setPaused] = useState(false);
const [readerNotice, setReaderNotice] = useState("");
const [showInstitutionField, setShowInstitutionField] = useState(false);
const screenContext = useArcadeScreen();

const arcadeContext = buildArcadeContext(screenContext);

const messagesEndRef = useRef<HTMLDivElement>(null);
const inputRef = useRef<HTMLTextAreaElement>(null);

useEffect(() => {
let cancelled = false;


async function loadInstitutionContext() {
  const { data, error: authError } = await supabase.auth.getUser();

  if (cancelled || authError || !data.user) return;

  const user = data.user;
  const appMetadata = user.app_metadata ?? {};
  const userMetadata = user.user_metadata ?? {};

  const candidate =
    appMetadata.institution_id ??
    userMetadata.institution_id ??
    "";

  if (typeof candidate === "string" && candidate.trim()) {
    setInstitutionId(candidate.trim());
  } else {
    setShowInstitutionField(true);
  }
}

void loadInstitutionContext();

return () => {
  cancelled = true;
  window.speechSynthesis?.cancel();
};


}, []);

useEffect(() => {
messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
}, [messages, loading]);

function stopReading() {
if ("speechSynthesis" in window) {
window.speechSynthesis.cancel();
}


setReading(false);
setPaused(false);
setReaderNotice("Reading stopped.");


}

function readText(text: string) {
if (!("speechSynthesis" in window)) {
setReaderNotice(
"Text-to-speech is not supported by this browser.",
);
return;
}


const selectedText = window.getSelection()?.toString().trim();
const content = selectedText || text.trim();

if (!content) {
  setReaderNotice(
    "Select some text or ask ARCADE a question first.",
  );
  return;
}

window.speechSynthesis.cancel();

const utterance = new SpeechSynthesisUtterance(content);
utterance.rate = readingSpeed;

utterance.onstart = () => {
  setReading(true);
  setPaused(false);
  setReaderNotice(
    selectedText
      ? "Reading your selected text."
      : "Reading the latest response.",
  );
};

utterance.onend = () => {
  setReading(false);
  setPaused(false);
  setReaderNotice("Finished reading.");
};

utterance.onerror = (event) => {
  setReading(false);
  setPaused(false);

  if (event.error !== "canceled" && event.error !== "interrupted") {
    setReaderNotice("Reading could not continue. Please try again.");
  }
};

window.speechSynthesis.speak(utterance);


}

function togglePauseReading() {
if (!("speechSynthesis" in window)) return;


if (window.speechSynthesis.paused) {
  window.speechSynthesis.resume();
  setPaused(false);
  setReaderNotice("Reading resumed.");
} else if (window.speechSynthesis.speaking) {
  window.speechSynthesis.pause();
  setPaused(true);
  setReaderNotice("Reading paused.");
}


}

async function sendMessage(messageText?: string) {
const message = (messageText ?? input).trim();


if (!message || loading) return;



const userMessage: Message = {
  id: crypto.randomUUID(),
  role: "user",
  content: message,
};

setMessages((current) => [...current, userMessage]);
setInput("");
setError("");
setLoading(true);

try {
  const response = await apiRequest<ArcadeResponse>(
    "/v1/arcade/chat",
    {
      method: "POST",
      body: JSON.stringify({
  institution_id: institutionId.trim() || null,

  message,

  context: arcadeContext,

  ...(conversationId
    ? { conversation_id: conversationId }
    : {}),
}),
      
    },
  );

  if (!response.success || !response.data?.reply) {
    throw new Error("ARCADE returned an unexpected response.");
  }

  setConversationId(response.data.conversation_id);

  setMessages((current) => [
    ...current,
    {
      id: crypto.randomUUID(),
      role: "assistant",
      content: response.data.reply,
    },
  ]);
} catch (caught) {
  const message =
    caught instanceof Error
      ? caught.message
      : "ARCADE could not complete your request.";

  setError(message);
} finally {
  setLoading(false);
  inputRef.current?.focus();
}


}

function startNewConversation() {
stopReading();
setMessages([]);
setConversationId("");
setInput("");
setError("");
setReaderNotice("");
inputRef.current?.focus();
}

async function copyMessage(message: Message) {
try {
await navigator.clipboard.writeText(message.content);
setCopiedMessageId(message.id);
window.setTimeout(() => setCopiedMessageId(""), 1800);
} catch {
setError("Could not copy the message. Please select the text instead.");
}
}

const latestAssistantMessage = [...messages]
.reverse()
.find((message) => message.role === "assistant");

return ( <main className="arcade-page"> <header className="arcade-topbar"> <div className="arcade-brand"> <div className="arcade-brand-mark"> <AudioLines size={23} strokeWidth={2.2} /> </div>

```
      <div>
        <div className="arcade-brand-name">
          ARCADE <span className="arcade-brand-dot">AI</span>
        </div>
        <div className="arcade-brand-caption">
          ARQLIQUE intelligence workspace
        </div>
      </div>
    </div>

    <div className="arcade-topbar-actions">
      <span className="arcade-status">
        <span className="arcade-status-dot" />
        AI assistant
      </span>

      <button
        className="arcade-icon-button"
        type="button"
        onClick={startNewConversation}
        title="Start a new conversation"
        aria-label="Start a new conversation"
      >
        <Plus size={19} />
      </button>
    </div>
  </header>

  <div className="arcade-layout">
    <aside className="arcade-sidebar">
      <button
        type="button"
        className="arcade-new-chat"
        onClick={startNewConversation}
      >
        <SquarePen size={17} />
        New conversation
      </button>

      <div className="arcade-sidebar-label">YOUR WORKSPACE</div>

      <div className="arcade-sidebar-item arcade-sidebar-item-active">
        <MessageSquare size={17} />
        <span>AI conversation</span>
      </div>

      <div className="arcade-sidebar-item">
        <BookOpen size={17} />
        <span>Learning assistant</span>
      </div>

      <div className="arcade-sidebar-label arcade-reader-heading">
        ON-SCREEN READER
      </div>

      <section className="arcade-reader-card">
        <div className="arcade-reader-title">
          <div className="arcade-reader-icon">
            <Headphones size={18} />
          </div>
          <div>
            <strong>Read aloud</strong>
            <span>Listen to text on screen</span>
          </div>
        </div>

        <div className="arcade-reader-controls">
          <button
            type="button"
            className="arcade-reader-control"
            onClick={() =>
              readText(
                latestAssistantMessage?.content ?? "",
              )
            }
            title="Read selected text or the latest ARCADE response"
            aria-label="Read selected text or latest response"
          >
            <Play size={16} fill="currentColor" />
          </button>

          <button
            type="button"
            className="arcade-reader-control"
            onClick={togglePauseReading}
            disabled={!reading}
            title={paused ? "Resume reading" : "Pause reading"}
            aria-label={paused ? "Resume reading" : "Pause reading"}
          >
            {paused ? (
              <Play size={16} fill="currentColor" />
            ) : (
              <Pause size={16} fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            className="arcade-reader-control"
            onClick={stopReading}
            title="Stop reading"
            aria-label="Stop reading"
          >
            <CircleStop size={17} />
          </button>
        </div>

        <label className="arcade-speed-label" htmlFor="arcade-speed">
          Reading speed
          <strong>{readingSpeed.toFixed(1)}×</strong>
        </label>

        <input
          id="arcade-speed"
          className="arcade-speed-slider"
          type="range"
          min="0.6"
          max="1.8"
          step="0.1"
          value={readingSpeed}
          onChange={(event) =>
            setReadingSpeed(Number(event.target.value))
          }
          aria-label="Reading speed"
        />

        <p className="arcade-reader-hint">
          Select text on the page, then press play to hear it.
        </p>

        {readerNotice && (
          <div className="arcade-reader-notice" role="status">
            <Volume2 size={14} />
            {readerNotice}
          </div>
        )}
      </section>

      <div className="arcade-sidebar-bottom">
        <div className="arcade-security-note">
          <div className="arcade-security-icon">
            <Check size={15} />
          </div>
          <div>
            <strong>Institution-aware</strong>
            <span>Access is checked by the API.</span>
          </div>
        </div>
      </div>
    </aside>

    <section className="arcade-main">
      <div className="arcade-conversation">
        {messages.length === 0 ? (
          <div className="arcade-welcome">
            <div className="arcade-welcome-symbol">
              <div className="arcade-welcome-symbol-inner">
                <Bot size={35} strokeWidth={1.7} />
              </div>
              <span className="arcade-sparkle arcade-sparkle-one">
                ✦
              </span>
              <span className="arcade-sparkle arcade-sparkle-two">
                ✧
              </span>
            </div>

            <div className="arcade-eyebrow">
              YOUR AI-POWERED ASSISTANT
            </div>

            <h1>
              Think clearly.
              <br />
              <span>Create more.</span>
            </h1>

            <p className="arcade-welcome-description">
              Meet ARCADE, your AI-powered assistant across the
              ARQLIQUE ecosystem. Explore ideas, learn new things,
              and turn your thoughts into action.
            </p>

            {showInstitutionField && (
              <div className="arcade-institution-panel">
                <label htmlFor="arcade-institution">
                  Institution ID
                </label>
                <input
                  id="arcade-institution"
                  value={institutionId}
                  onChange={(event) =>
                    setInstitutionId(event.target.value)
                  }
                  placeholder="Enter your institution UUID"
                  autoComplete="off"
                />
                <span>
                  Use an institution you are authorised to access.
                  The server verifies your permissions.
                </span>
              </div>
            )}

            <div className="arcade-quick-actions">
              {quickActions.map((action) => {
                const ActionIcon = action.icon;

                return (
                  <button
                    className="arcade-quick-card"
                    type="button"
                    key={action.title}
                    onClick={() => {
                      void sendMessage(action.prompt);
                    }}
                    disabled={loading}
                  >
                    <span className="arcade-quick-icon">
                      <ActionIcon size={19} />
                    </span>
                    <span className="arcade-quick-copy">
                      <strong>{action.title}</strong>
                      <span>{action.description}</span>
                    </span>
                    <ArrowRight
                      className="arcade-quick-arrow"
                      size={16}
                    />
                  </button>
                );
              })}
            </div>

            <div className="arcade-reader-prompt">
              <VolumeX size={16} />
              <span>
                Prefer listening? Use the on-screen reader to hear
                ARCADE responses aloud.
              </span>
            </div>
          </div>
        ) : (
          <div className="arcade-message-list">
            {messages.map((message) => (
              <article
                key={message.id}
                className={`arcade-message arcade-message-${message.role}`}
              >
                <div className="arcade-message-avatar">
                  {message.role === "assistant" ? (
                    <AudioLines size={19} />
                  ) : (
                    <span>Y</span>
                  )}
                </div>

                <div className="arcade-message-body">
                  <div className="arcade-message-author">
                    {message.role === "assistant" ? "ARCADE" : "You"}
                  </div>

                  <div className="arcade-message-text">
                    {message.content}
                  </div>

                  {message.role === "assistant" && (
                    <div className="arcade-message-actions">
                      <button
                        type="button"
                        onClick={() => void copyMessage(message)}
                        title="Copy response"
                      >
                        {copiedMessageId === message.id ? (
                          <Check size={15} />
                        ) : (
                          <Copy size={15} />
                        )}
                        {copiedMessageId === message.id
                          ? "Copied"
                          : "Copy"}
                      </button>

                      <button
                        type="button"
                        onClick={() => readText(message.content)}
                        title="Read this response aloud"
                      >
                        <Volume2 size={15} />
                        Read aloud
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}

            {loading && (
              <div className="arcade-thinking" role="status">
                <div className="arcade-message-avatar">
                  <AudioLines size={19} />
                </div>
                <div>
                  <strong>ARCADE is thinking</strong>
                  <div className="arcade-thinking-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
                <LoaderCircle
                  className="arcade-loading-icon"
                  size={17}
                />
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {error && (
        <div className="arcade-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="arcade-composer-area">
        <form
          className="arcade-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void sendMessage();
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="Ask ARCADE anything..."
            rows={1}
            maxLength={20000}
            aria-label="Message ARCADE"
            disabled={loading}
          />

          <button
            type="submit"
            className="arcade-send-button"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            title="Send message"
          >
            {loading ? (
              <LoaderCircle className="arcade-loading-icon" size={19} />
            ) : (
              <Send size={18} />
            )}
          </button>
        </form>

        <div className="arcade-composer-footer">
          <span>
            <Sparkles size={13} />
            Powered by ARQLIQUE ARCADE
          </span>
          <span>
            Enter to send <span className="arcade-footer-separator">·</span>{" "}
            Shift + Enter for a new line
            <ArrowDown size={13} />
          </span>
        </div>
      </div>
    </section>
  </div>
</main>


);
}
