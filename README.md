# ReadMe · Chat with your PDFs

Upload a PDF, ask a question, and use the page numbers beneath the answer to check the original. ReadMe supports text PDFs and English scans. Choose **Summarize**, **Key points**, or **Study questions**, or ask something specific like “How does the example on pages 34–36 illustrate overfitting?”

## High-level architecture

ReadMe uses **OpenAI’s gpt-oss-20b hosted by Groq** to generate answers. The [Express API](./server/index.js) calls Groq through LangChain’s `ChatGroq` client. The default model ID is `openai/gpt-oss-20b`, and only a Groq API key is needed for generation.

![ReadMe high-level architecture showing authenticated PDF uploads, local OCR and embeddings, Qdrant retrieval, OpenAI gpt-oss-20b hosted by Groq, and file deletion](./architecture.png)

[View full-size diagram](./architecture.png) · [Open editable SVG](./architecture.svg) · [Run locally](#run-locally) · [API](#api) · [Troubleshooting](#troubleshooting)

## Using ReadMe

1. Sign in with Clerk and select **Upload PDF**. **My uploads** shows your filenames and indexing progress. A page count appears when a file is ready.
2. Select a file to chat with it. Each question searches only that PDF. Switching files clears the visible conversation.
3. Read the Markdown answer in dark or light mode. The source line shows unique page numbers in order, such as **Pages 1, 2, 7**. It doesn't display the underlying excerpts.
4. To delete a finished or failed upload, select the trash icon beside its name and confirm **Remove PDF**. This permanently removes the local file, its Qdrant passages and its BullMQ job.

> **Checking an answer**
>
> ReadMe lists the model's cited pages when they match the retrieved text. If no citations match, it lists the pages supplied to the model. Check the original for formulas, tables and handwriting that OCR may have misread.

## How retrieval works

The [PDF worker](./server/worker.js) reads the file from disk. [pdf-parse and Tesseract.js](./server/extract.js) extract text, using local English OCR for pages with sparse or repeated short text layers. [LangChain](./server/index-pdf.js) splits each page into chunks of up to 1,000 characters with up to 180 characters of overlap.

[Transformers.js](./server/embeddings.js) runs the quantized [BGE small English model](https://huggingface.co/Xenova/bge-small-en-v1.5) on the CPU. Qdrant stores the text, page metadata and 384-dimensional vectors in `pdf-bge-small-en-v1-5-ocr-v2`.

The [retriever](./server/retrieval.js) applies any requested page range first, then chooses how much text to send to Groq.

| Question | How ReadMe selects context |
| --- | --- |
| “Explain pages 4–6.” | Restricts retrieval to those pages. If the selection fits the 12,500-character budget, it includes every chunk in order. |
| “Summarize the whole document.” | For longer files, samples headings and text from up to 100 pages across the document. |
| “Where does the report mention project ZEBRA-991?” | For longer files, combines exact term matches with vector similarity and adds neighboring passages for context. |

### Data flow

OCR and embeddings run locally. Clerk handles authentication. Groq receives each question and the selected text, which can include the full contents of a short PDF.

## Run locally

Use Node.js 24, pnpm 11 and Docker with Compose. You also need a [Clerk application](https://dashboard.clerk.com/) and a [Groq API key](https://console.groq.com/keys).

### 1. Install dependencies

```sh
git clone https://github.com/Neerajkr-jha/RAG-PDF-AI-Agent.git
cd RAG-PDF-AI-Agent
pnpm --dir client install
pnpm --dir server install
```

### 2. Configure credentials

Create `client/.env.local` using keys from the same Clerk application.

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
```

Create `server/.env`. Only the Groq key is required for the default local setup.

```dotenv
GROQ_API_KEY=your_groq_api_key

# Optional overrides, shown with their defaults
GROQ_MODEL=openai/gpt-oss-20b
QDRANT_URL=http://localhost:6333
CLIENT_ORIGIN=http://localhost:3000
```

Express reads Clerk keys from `client/.env.local` during local development. If the server runs separately, set `CLERK_SECRET_KEY` and `CLERK_PUBLISHABLE_KEY` in its environment. Keep secrets out of Git.

The first embedding request downloads and caches the model. No Hugging Face API key is required.

### 3. Start the services

Run these commands from the repository root to start Valkey on port 6379 and Qdrant on port 6333.

```sh
docker compose up -d
docker compose ps
```

Start each process in a separate terminal from the repository root.

| Process | Command | Purpose |
| --- | --- | --- |
| Express | `pnpm --dir server dev` | Serves the [API](http://localhost:8000/) on port 8000 |
| BullMQ worker | `pnpm --dir server dev:worker` | Reads PDFs, runs OCR and indexes passages |
| Next.js | `pnpm --dir client dev` | Serves the workspace at [localhost:3000](http://localhost:3000) |

The API and worker need access to the same `server/uploads/` directory. For a quick check, sign in, upload a PDF containing a distinctive phrase, wait for indexing, and ask which page contains it.

## API

The [Express API](./server/index.js) listens at `http://localhost:8000`. All routes except the health check require `Authorization: Bearer <Clerk session token>`. Use the `jobId` from the upload response as the document ID.

| Method | Route | Result |
| --- | --- | --- |
| GET | `/` | Returns `{"status":"All good"}` when Express is running. |
| POST | `/upload/pdf` | Accepts a multipart field named `pdf`. Returns HTTP 202 and `jobId` when queued. |
| GET | `/upload/pdf/:id` | Returns `state` and `progress`. |
| GET | `/documents` | Lists the signed-in user's uploads, newest first. |
| GET | `/chat?documentId=<jobId>&q=<question>` | Returns a Markdown `message` and a sorted array of `pages`. |
| DELETE | `/documents/:id` | Removes a completed or failed upload. Returns HTTP 204. |

[Document routes](./server/documents.js) check the Clerk user ID against the owner recorded in Valkey. Older uploads without an owner stay hidden. Upload them again while signed in to create personal copies.

## Tests

Run the server tests from the repository root.

```sh
node --test server/documents.test.js server/embeddings.test.js server/retrieval.test.js
```

These tests cover upload ownership and deletion, local embedding quality, scan detection, page ranges and retrieval. They use temporary files and test doubles for the queue and vector store.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Upload stays queued | Confirm the worker is running and Valkey is reachable on port 6379. Large scans can take several minutes. |
| A file is missing | Check the signed-in account and the worker logs. Valkey holds the upload and ownership records. |
| Sign-in works but the API returns 401 | Check that both processes use the same Clerk application and that `CLIENT_ORIGIN` matches the browser origin. |
| A question returns no indexed text | Check the selected PDF, page range and [Qdrant dashboard](http://localhost:6333/dashboard). |
| Groq returns 429 | Wait a minute before retrying. Narrow the question to a few pages if necessary. |

Git ignores `server/uploads/`. Keep Valkey and Qdrant private and preserve their data alongside the PDFs if you need the library to survive container replacement. The supplied [Compose file](./docker-compose.yml) does not define persistent volumes.
