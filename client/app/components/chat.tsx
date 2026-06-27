"use client";

import * as React from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface Doc {
  pageContent?: string;
  metadata?: {
    loc?: {
      pageNumber?: number;
    };
    source?: string;
  };
}

interface IMessage {
  role: "assistant" | "user";
  content?: string;
  documents?: Doc[];
}

const ChatComponent: React.FC = () => {
  const [message, setMessage] = React.useState<string>("");
  const [messages, setMessages] = React.useState<IMessage[]>([]);
  const [loading, setLoading] = React.useState<boolean>(false);
  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendChatMessage = async () => {
    if (!message.trim()) return;

    const userMessage = message;
    setMessage("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      const res = await fetch(
        `http://localhost:8000/chat?q=${encodeURIComponent(userMessage)}`
      );
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data?.message, documents: data?.docs },
      ]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Something went wrong." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendChatMessage();
    }
  };

  return (
    <div className="flex flex-col h-screen pb-32 pt-6 px-4 overflow-y-auto">

      {/* Empty state */}
      {messages.length === 0 && !loading && (
        <div className="flex flex-col items-center justify-center flex-1 text-center gap-2">
          {/* <div className="text-4xl">📄</div> */}
          <h2 className="text-xl font-sans">Ask anything about your PDF</h2>
          <p className="text-muted-foreground text-2xl">
            Upload a PDF from the sidebar and start chatting
          </p>
        </div>
      )}

      {/* Messages */}
      <div className="flex flex-col gap-6 max-w-2xl mx-auto w-full">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex gap-3 ${
              msg.role === "user" ? "flex-row-reverse" : "flex-row"
            }`}
          >
            {/* Avatar */}
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {msg.role === "user" ? "You" : "AI"}
            </div>

            {/* Bubble */}
            <div className="flex flex-col gap-2 max-w-[80%]">
              <div
                className={`rounded-2xl px-4 py-3 text-xl leading-relaxed shadow-sm ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground rounded-tr-sm"
                    : "bg-muted text-foreground rounded-tl-sm"
                }`}
              >
                {msg.content}
              </div>

              {/* Source docs */}
              {msg.documents && msg.documents.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-xs text-muted-foreground font-medium px-1">
                    Sources:
                  </p>
                  {msg.documents.map((doc, j) => (
                    <div
                      key={j}
                      className="text-xs bg-background border border-border rounded-lg px-3 py-2 text-muted-foreground"
                    >
                      {doc.metadata?.loc?.pageNumber && (
                        <span className="font-semibold text-foreground">
                          Page {doc.metadata.loc.pageNumber} ·{" "}
                        </span>
                      )}
                      {doc.pageContent?.slice(0, 120)}...
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold shrink-0">
              AI
            </div>
            <div className="bg-muted rounded-2xl rounded-tl-sm px-4 py-3 flex gap-1 items-center">
              <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:0ms]" />
              <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:300ms]" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input — blurred glass effect */}
      <div className="fixed bottom-0 left-[350px] right-0 px-4 pb-4 pt-2 bg-background/60 backdrop-blur-md border-t border-border/40">
        <div className="flex w-full max-w-2xl mx-auto items-end gap-2">
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about your PDF"
            className="resize-none flex-1 min-h-[56px] max-h-[160px] font-serif bg-background/80"
          />
          <Button
            onClick={handleSendChatMessage}
            disabled={!message.trim() || loading}
            className="h-14 px-6 font-mono"
          >
            {loading ? "..." : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ChatComponent;