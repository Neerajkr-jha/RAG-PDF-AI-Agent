import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, BookOpen, FileText, List, Sparkles, TextQuote } from "lucide-react";
import type { Pdf, RequestApi } from "../page";

type Message = { question: string; answer?: string; pages?: number[]; error?: string };
const prompts = [
  { title: "Summarize", icon: TextQuote, query: "Summarize this PDF section by section." },
  { title: "Key points", icon: List, query: "What are the main points and key takeaways?" },
  { title: "Study questions", icon: BookOpen, query: "Create study questions and answers covering all topics in this document." },
];

export default function Chat({ pdf, request }: { pdf?: Pdf; request: RequestApi }) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const last = useRef<HTMLElement>(null);
  const ready = pdf?.state === "completed";
  const failed = pdf?.state === "failed";

  useEffect(() => {
    last.current?.scrollIntoView({ block: "start" });
  }, [messages.length]);

  async function ask(question: string) {
    question = question.trim();
    if (!ready || !pdf || loading || !question) return;
    setLoading(true);
    setInput("");
    setMessages(old => [...old, { question }]);
    let result: Message;
    try {
      const params = new URLSearchParams({ documentId: pdf.id, q: question });
      const response = await request("/chat?" + params);
      const { message, pages } = await response.json();
      if (!message) throw new Error("Empty response. Please try again.");
      result = { question, answer: message, pages };
    } catch (error) {
      result = { question, error: error instanceof Error ? error.message : "Could not answer." };
    }
    setMessages(old => [...old.slice(0, -1), result]);
    setLoading(false);
  }

  return <>
    <div className="conversation">
      {!messages.length && <div className="welcome">
        <div className="paper"><FileText size={42} strokeWidth={1.4} /><Sparkles size={21} /></div>
        <h1>{ready ? "What would you like to know?" : !pdf ? "Chat with your PDF" : failed ? "Couldn’t read this PDF" : "Reading your PDF…"}</h1>
        <p>{ready ? "Ask a question or start with a suggestion." : !pdf ? "Upload a PDF to get answers with page references."
          : failed ? "Try uploading a readable, unlocked PDF." : "Indexing pages · " + pdf.progress + "%"}</p>
        {ready && <div className="suggestions">{prompts.map(({ title, icon: Icon, query }) =>
          <button key={title} onClick={() => ask(query)}><Icon />{title}</button>)}</div>}
      </div>}
      {messages.map(({ question, answer, pages, error }, index) =>
        <article key={index} ref={index === messages.length - 1 ? last : undefined}>
          <p className="question">{question}</p>
          <div className="assistant"><Sparkles size={17} /> ReadMe</div>
          {error ? <p role="alert">{error}</p> : answer ?
            <div className="prose"><Markdown remarkPlugins={[remarkGfm]} skipHtml
              components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}>
              {answer}
            </Markdown></div> : <p className="thinking" role="status">Reading the relevant pages…</p>}
          {!!pages?.length && <p className="source-pages">
            <BookOpen size={16} aria-hidden /> {pages.length === 1 ? "Page" : "Pages"} {pages.join(", ")}
          </p>}
        </article>)}
    </div>
    <footer>
      <form onSubmit={event => { event.preventDefault(); ask(input); }}>
        <textarea rows={1} aria-label="Ask a question" placeholder={ready ? "Ask about this PDF…" : "Select a ready PDF to chat"}
          disabled={!ready} value={input} onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              ask(input);
            }
          }} />
        <button disabled={loading || !ready || !input.trim()} aria-label="Send question"><ArrowUp /></button>
      </form>
      <small>Check important details against the original PDF.</small>
    </footer>
  </>;
}
