# ReadMe · RAG PDF AI Agent

ReadMe lets you upload a text-based PDF or an English scan, ask questions, and see supporting page numbers. Answers render Markdown headings, emphasis, lists, tables and code. Use the sun or moon button to switch themes.

The app uses retrieval-augmented generation (RAG). A background worker indexes the PDF once. For each question, the API selects passages from the chosen PDF and sends them with the question to Groq. The default model is now `openai/gpt-oss-20b`. Set `GROQ_MODEL` in `server/.env` to select another available chat model.

> **Check the sources.** The model is instructed to use the PDF alone and cite pages. OCR can misread formulas, tables and handwriting. Check the listed pages to verify important details.

## Architecture

![Original architecture showing PDF indexing through BullMQ and Valkey, followed by Qdrant retrieval and answer generation through Groq](./architecture.png)

The diagram shows the original hosted embedding setup. In the local version, [Transformers.js](https://huggingface.co/Xenova/bge-small-en-v1.5) runs the quantized BGE model on the CPU in both the worker and the API. The queue, retrieval flow, and Groq generation step stay the same.

| Stage | What happens |
| --- | --- |
| Upload | The Next.js client sends a PDF to Express. Multer saves it under `server/uploads/`, then BullMQ queues the file path in Valkey. |
| Index | The worker extracts text with pdf-parse and runs local Tesseract OCR on sparse pages and repeated short text layers. LangChain splits text into 1,000-character chunks with up to 180 characters of overlap. It stores the text and 384-dimensional vectors in Qdrant. |
| Retrieve | Short files fit in full. Detailed questions use keyword and vector matches plus adjacent chunks. Overviews sample headings and text across up to 100 pages. Try `Explain pages 34-36` to restrict the search. |
| Answer | Groq generates the answer. Express returns it alongside the retrieved documents for the chat UI. |

## Run locally

Use Node.js 24, pnpm 11, and Docker with Compose. You'll also need a [Clerk application](https://dashboard.clerk.com/) for sign-in and a [Groq API key](https://console.groq.com/keys) for answers.

### 1. Install dependencies

```sh
git clone https://github.com/Neerajkr-jha/RAG-PDF-AI-Agent.git
cd RAG-PDF-AI-Agent
pnpm --dir client install
pnpm --dir server install
```

### 2. Configure the environment

Create `client/.env.local` with the keys from your Clerk application.

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
```

For local development, Express reads the Clerk keys from `client/.env.local`. For separate deployments provide `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, and the frontend origin as `CLIENT_ORIGIN` on the server. The default origin is `http://localhost:3000`.

Create `server/.env` with your Groq key and Qdrant address.

```dotenv
GROQ_API_KEY=your_groq_api_key
QDRANT_URL=http://localhost:6333
```

Keep both environment files out of Git. Check which embedding setup your checkout uses before starting.

| If your checkout contains… | Setup |
| --- | --- |
| `server/embeddings.js` | Transformers.js downloads and caches `Xenova/bge-small-en-v1.5` on first use. No Hugging Face API key is needed. |
| `HuggingFaceInferenceEmbeddings` in `server/worker.js` | The original version calls hosted inference. Add `HF_API_KEY` to `server/.env` with an inference-enabled token and available credits. |

The OCR-enabled worker writes to `pdf-bge-small-en-v1-5-ocr-v2`. Re-upload files from older indexes if they have not been migrated. The original diagram shows the hosted setup before OCR and document selection.

### 3. Start the services

From the repository root, start Valkey on port 6379 and Qdrant on port 6333.

```sh
docker compose up -d
docker compose ps
```

Run each command below in a separate terminal from the repository root. The worker and API must share the same uploads directory.

| Process | Command |
| --- | --- |
| Express API | `pnpm --dir server dev` |
| PDF worker | `pnpm --dir server dev:worker` |
| Next.js client | `pnpm --dir client dev` |

### 4. Try a question

1. Open [localhost:3000](http://localhost:3000) and sign in.
2. Upload a PDF or choose an indexed file under **My uploads**. For a quick test, use a document containing a distinctive date or name.
3. Wait until the progress indicator changes to a page count. The upload response only confirms that the job was queued.
4. Ask about that date or name. Compare the answer with the listed pages.

### Remove a PDF

Select the trash icon beside a finished or failed upload and confirm **Remove PDF**. This permanently removes its local file, Qdrant passages and BullMQ job. Older uploads without an owner are hidden. Re-upload those documents while signed in to create personal copies.

## API reference

The client calls `http://localhost:8000` with a Clerk session token in the Authorization bearer header. Only the health endpoint is public.

| Method | Route | Result |
| --- | --- | --- |
| GET | [`/`](http://localhost:8000/) | Returns `{"status":"All good"}` when Express is running. |
| POST | `/upload/pdf` | Accepts a multipart form field named `pdf` and returns a `jobId` after queueing. |
| GET | `/upload/pdf/:id` | Returns the indexing state and an error message if the job failed. |
| GET | `/documents` | Lists the current user’s PDFs and indexing states. |
| DELETE | `/documents/:id` | Deletes a finished or failed upload belonging to the signed-in user. |
| GET | `/chat?documentId=<jobId>&q=<question>` | Returns `message` with the answer and `pages` with unique, sorted page numbers. |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Upload succeeds but no sources appear | Confirm the worker is running, then check its logs and the [Qdrant dashboard](http://localhost:6333/dashboard). |
| Worker reports no valid text | Verify the scan is legible and in English. OCR runs locally and can take several minutes on long files. |
| Local model fails to load | The initial download needs internet access. From the repository root, run `node --test server/embeddings.test.js` to test local embedding and ranking independently of Groq and Qdrant. |
| Chat fails after indexing | Check the API terminal, the Groq key, and connectivity to Qdrant. The Express health route only checks that the API is running. |

## Data and access

This project is intended for local development. Clerk gates the UI, but the Express routes do not verify Clerk sessions. The PDF picker and API expose a shared library to anyone with access. Filtering by document separates retrieval results but provides no user-level access control. Use non-sensitive sample documents and keep the services private.

Git ignores `server/uploads/`. Files stay on disk until removed. With local embeddings, vector generation runs on your machine. Groq receives each question and selected text, which can include the entire contents of short documents.
