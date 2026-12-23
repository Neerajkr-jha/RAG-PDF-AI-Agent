import { useRef } from "react";
import { LoaderCircle, Upload } from "lucide-react";

export default function FileUpload({ busy, onFile }: { busy: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input hidden type="file" ref={input} accept="application/pdf,.pdf"
      onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) onFile(file);
      }} />
    <button className="upload" disabled={busy} onClick={() => input.current?.click()}>
      {busy ? <LoaderCircle className="spin" /> : <Upload />}
      {busy ? "Uploading…" : "Upload PDF"}
    </button>
  </>;
}
