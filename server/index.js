import 'dotenv/config';
import express from 'express'
import cors from 'cors'
import multer from 'multer';
import { Queue } from "bullmq";
import { QdrantVectorStore } from "@langchain/qdrant";
import { HuggingFaceInferenceEmbeddings } from "@langchain/community/embeddings/hf";
import { ChatGroq } from "@langchain/groq";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";

const queue = new Queue("file-upload-queue", {
    connection: {
        host: 'localhost',
        port: 6379
    }
});

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/')
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
        cb(null, `${uniqueSuffix}-${file.originalname}`)
    }
})

const upload = multer({ storage: storage })
const app = express();
app.use(cors());

const embeddings = new HuggingFaceInferenceEmbeddings({
    apiKey: process.env.HF_API_KEY,
    model: "BAAI/bge-small-en-v1.5",
});

const llm = new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: "llama-3.3-70b-versatile",
    temperature: 0,
});

app.get('/', (req, res) => {
    res.json({ status: "All good" })
})

app.post("/upload/pdf", upload.single('pdf'), async (req, res) => {
    await queue.add('file-ready', JSON.stringify({
        filename: req.file.originalname,
        destination: req.file.destination,
        path: req.file.path,
    }))
    res.json({ message: "uploaded" })
})

app.get('/chat', async (req, res) => {
    try {
        const userQuery = req.query.q || "what is GST REG-01";

        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, {
            url: process.env.QDRANT_URL || 'http://localhost:6333',
            collectionName: "langchainjs-testing",
        });

        const retriever = vectorStore.asRetriever({ k: 2 });
        const relevantDocs = await retriever.invoke(userQuery);


        const context = relevantDocs
            .map((doc, i) => `[${i + 1}] ${doc.pageContent}`)
            .join("\n\n");

        const prompt = ChatPromptTemplate.fromTemplate(`
            You are a helpful assistant. You have been provided some document context below.
            
            Use the context to answer the question if it's relevant.
            If the context doesn't contain enough information, use your own knowledge to answer.
            Always try to give a helpful and complete answer.

            Context from document:
            {context}

            Question: {input}
        `);

        const chain = prompt.pipe(llm).pipe(new StringOutputParser());

        const answer = await chain.invoke({
            input: userQuery,
            context: context,
        });

        return res.json({ message: answer, docs: relevantDocs });

    } catch (error) {
        console.error("Chat error:", error);
        return res.status(500).json({ error: error.message });
    }
})

app.listen(8000, () => console.log(`Server is running on PORT: 8000`))