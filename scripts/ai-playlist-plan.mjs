// The curated AI playlist: order, roles, notes, gaps and build checkpoints.
// Video titles, durations and chapters are NOT written here. They come from
// src/data/roadmaps/video-meta.json (node scripts/fetch-video-meta.mjs).

/** "7:44:10" or "12:34" -> seconds */
export function hms(text) {
  const p = text.split(":").map(Number);
  if (p.some((n) => !Number.isInteger(n) || n < 0)) throw new Error(`Bad timestamp ${text}`);
  return p.reduce((total, n) => total * 60 + n, 0);
}

const V = (ref, label, topic, role, note) => ({ kind: "video", ref, label, topic, role, note });
const GAP = (id, title, note, see = []) => ({ kind: "gap", id, title, note, see });
const CP = (id, title, description) => ({ kind: "checkpoint", id, title, description });

// ref = YouTube id. role: core = watch it, skim = watch fast for the ideas, optional = only if you want it.
export const YT = {
  python: "_aWbUudZ5Yo", numpy: "Utgwk0r9Zq4", pandas: "QUaSmqBeR9w", dataviz: "-jTD74eEy2I",
  pydantic: "lRArylZCeOs", git: "AB3J8ufDYHQ", linux: "e01GGTKmtpc", react: "Xe8CkYZvCig",
  fastapi: "pGQfWLN2tMY", rest: "-58TX3yCHI4", auth: "pkKn8q5AvsY", kafka: "ZJJHm_bd9Zo",
  websocket: "WS352jTTkPU", sql: "p1epCuYb5OQ", vectordb: "8KrTO9bS91s", ml: "JxgmHe2NyeY",
  dl: "d2kxUVwWWwU", llm: "YHNi88FaGug", genai1: "4RtKGasvNC0", genai2: "YIv_GDxJqbA",
  genai3: "GNkqbA9aDao", aptitude: "rRABH8uiGDU",
};

export const PLAYLIST = {
  "p1-foundations": [
    V(YT.python, "Python full course", "Python basics to advanced", "core", "Core Python. Skip chapters you already know."),
    V(YT.git, "Git and GitHub (Hindi)", "Git and GitHub", "core", "Hindi. Needed before any project goes on GitHub."),
    V(YT.rest, "REST API primer", "REST, HTTP and JSON", "core", "Short primer before FastAPI. It mentions JavaScript, so focus on the HTTP ideas."),
    V(YT.fastapi, "FastAPI full course (Pydantic, Postgres, Docker)", "FastAPI", "core", "Also teaches Pydantic (2:29:30), SQLAlchemy with PostgreSQL (5:12:30), Docker (7:44:10) and a Render deploy (8:13:15)."),
    V(YT.sql, "SQL in one shot", "SQL", "core", "Joins, aggregations and window functions."),
    V(YT.linux, "Linux and Bash (Hindi)", "Linux and Bash", "core", "Hindi. Permissions, pipes and scripting."),
    V(YT.auth, "Authentication: JWT and refresh tokens (Node)", "Authentication", "skim", "Built with Node and Express, not Python. Learn the ideas, then redo them in FastAPI."),
    V(YT.pydantic, "Pydantic crash course", "Pydantic", "optional", "Mostly repeats the Pydantic section inside the FastAPI video. Watch it only to go deeper."),
    V(YT.kafka, "Kafka crash course (Node)", "Kafka basics", "optional", "Queues and events. It ends with Node.js. Optional for your Python stack."),
    V(YT.react, "React crash course", "React basics", "optional", "Demo UIs only. Bonus."),
    GAP("gap-bash", "Bash scripting and environment variables", "No video yet. The Linux video covers commands, not scripts."),
    GAP("gap-oauth", "OAuth2 and role-based access", "No video yet. The authentication video covers tokens and OTP, not OAuth2."),
    GAP("gap-sql-windows", "SQL window functions and CTEs", "No video yet. The SQL video has no chapter on them."),
    GAP("gap-testing", "Testing, logging, retries, caching and rate limiting", "Learn pytest, logging, retry with backoff, caching and rate limits from the library docs."),
    CP("cp-p1", "Build checkpoint: a small API on GitHub", "A FastAPI service with Postgres and JWT login, a few pytest tests and a README, pushed to GitHub."),
  ],
  "p2-llm-apis": [
    V(YT.websocket, "WebSockets vs polling vs SSE", "WebSockets and SSE", "skim", "Short. SSE is how LLM tokens stream to a browser. The examples mix Node and Python."),
    V(YT.llm, "LLM fundamentals", "LLM basics and APIs", "core", "Tokens, context window, prompting, few-shot, chain-of-thought, OpenAI and Anthropic APIs, streaming, structured outputs and tool calls."),
    CP("cp-p2", "Build checkpoint: an LLM caller", "A script or endpoint that calls two LLM APIs, streams the answer and returns JSON validated with Pydantic, including one tool call."),
  ],
  "p3-rag": [
    V(YT.vectordb, "Vector databases (Chroma, Pinecone, Weaviate)", "Embeddings and vector search", "core", "No chapter list, so scrub through it."),
    GAP("gap-rag-pipeline", "A RAG pipeline end to end", "Part 2 of the agent course builds one inside a LangGraph chatbot. It needs the LangGraph basics from part 1 first.", [
      { youtubeId: YT.genai2, t: "5:23:25", label: "RAG in an agentic chatbot" },
    ]),
    GAP("gap-chunking", "Document parsing and chunking", "No video yet. Cover PDF and HTML parsing, then fixed, recursive and structure-aware chunking."),
    GAP("gap-hybrid", "Hybrid search (BM25 plus vectors)", "No video yet."),
    GAP("gap-rerank", "Reranking", "No video yet."),
    CP("cp-p3", "Build checkpoint: a RAG app over your own files", "A RAG app over your own PDFs that cites its sources and says it does not know when the answer is not in them."),
  ],
  "p4-ml": [
    V(YT.numpy, "NumPy", "NumPy", "core", "Prerequisite for the ML videos."),
    V(YT.pandas, "Pandas", "Pandas", "core", "Prerequisite for the ML videos."),
    V(YT.ml, "Machine learning in 6 hours", "Machine learning basics", "core", "Long. Start with supervised vs unsupervised, overfitting and metrics."),
    GAP("gap-ml-metrics", "ML metrics: accuracy, precision, recall, F1, ROC-AUC", "No video yet. The ML video has no chapter on evaluation metrics."),
    V(YT.dl, "Deep learning in 5 hours", "Deep learning basics", "core", "Neural networks and backprop. After ML basics."),
    GAP("gap-pytorch", "PyTorch tensors and the training loop", "No video yet."),
    V(YT.dataviz, "Matplotlib and Seaborn", "Data visualization", "optional", "Useful for data work, not on the critical path."),
    CP("cp-p4", "Build checkpoint: a trained and evaluated model", "A notebook that trains a scikit-learn model with a train, validation and test split, reports accuracy, precision, recall and F1, and ends with a short written conclusion."),
  ],
  "p5-agents": [
    V(YT.genai1, "Agentic AI with LangGraph, part 1: agents, LangChain, workflows", "Agents and LangGraph basics", "core", "Async, Pydantic, single and multi-agent systems with LangChain, then LangGraph workflows. No RAG or chunking here."),
    V(YT.genai2, "Agentic AI with LangGraph, part 2: chatbot, memory, tools, RAG, deployment", "Agentic chatbot, tools and deployment", "core", "Memory, tools, RAG (5:23:25), human-in-the-loop (6:19:10), Docker with GitHub Actions on AWS (7:15:21) and a Render deploy (8:20:48)."),
    V(YT.genai3, "Agentic AI with LangGraph, part 3: multi-agent, guardrails, MCP, evals", "Multi-agent, MCP and guardrails", "core", "Guardrails (3:08:31), MCP (6:09:06) and agent evaluation (9:34:03)."),
    CP("cp-p5", "Build checkpoint: an agent with tools", "An agent with at least two tools, memory and a human approval step, with a README and an architecture diagram."),
  ],
  "p6-evals": [
    GAP("gap-rag-evals", "RAG evals, golden dataset and LLM-as-judge", "No video yet. Build 50 or more hand-labeled questions, then measure recall@k, faithfulness and correctness."),
    GAP("gap-agent-evals", "Guardrails and agent evaluation", "Covered by chapters in part 3 of the agent course.", [
      { youtubeId: YT.genai3, t: "3:08:31", label: "Guardrails" },
      { youtubeId: YT.genai3, t: "9:34:03", label: "Agent evaluation" },
    ]),
    CP("cp-p6", "Build checkpoint: an eval report", "A golden set of 50 or more labeled questions for your RAG app, an eval script and a report with recall@k and faithfulness."),
  ],
  "p7-deploy": [
    GAP("gap-deploy", "Docker, CI/CD and one cloud", "Covered by chapters in other videos.", [
      { youtubeId: YT.fastapi, t: "7:44:10", label: "Docker and Docker Compose" },
      { youtubeId: YT.genai2, t: "7:15:21", label: "Docker, GitHub Actions and AWS" },
      { youtubeId: YT.genai2, t: "8:20:48", label: "Deploy on Render" },
    ]),
    CP("cp-p7", "Build checkpoint: a live deployment", "Your RAG or agent app running from a Docker image, with a GitHub Actions workflow and a public URL."),
  ],
  "p8-finetune": [
    GAP("gap-finetune", "Fine-tuning: LoRA, QLoRA, PEFT and TRL", "No video yet. First learn when to prompt, use RAG or fine-tune."),
    CP("cp-p8", "Build checkpoint: a small fine-tune", "A small LoRA fine-tune compared with plain prompting on the same test questions."),
  ],
  "p9-fde": [
    V(YT.aptitude, "Aptitude for placements", "Aptitude", "optional", "Not part of the AI roadmap. Do it before placement interviews."),
    CP("cp-p9", "Build checkpoint: a client-ready write-up", "A one-page summary, an architecture diagram and a 5 minute demo that a non-technical person can follow."),
  ],
};

export const ALL_YOUTUBE_IDS = Object.values(YT);

// ---------------------------------------------------------------------------------
// Which video chapters teach which roadmap topic. Matched by chapter TITLE only: nobody has
// watched the videos to confirm the content. Topics missing here have no matching chapter.
// M = chapters of that video whose title matches. W = the whole video (it has no chapter list).
// ---------------------------------------------------------------------------------
const M = (yt, match) => ({ yt, match });
const W = (yt) => ({ yt, whole: true });

export const TOPIC_CHAPTERS = {
  // Python and data
  "1-python-basics": [M(YT.python, /^(Loops concept|For loop|While loop|Functions in Python|Data structures overview|Lists in Python|Dictionaries)/)],
  "1-python-oop": [M(YT.python, /^(Object Oriented Programming|OOPs project)/)],
  "1-python-decorators": [M(YT.python, /^Advanced Python concepts/)],
  "1-python-async": [M(YT.genai1, /^Asynchronous Programming/)],
  "1-python-types": [M(YT.fastapi, /^(Virtual Environment Setup|Creating Pydantic Base Models & Type Hints)/)],
  "1-numpy-arrays": [M(YT.numpy, /^NumPy Arrays$/)],
  "1-numpy-slicing": [M(YT.numpy, /^Arrays Indexing and Slicing/)],
  "1-numpy-linalg": [M(YT.numpy, /^Array operations/)],
  "1-pandas-df": [M(YT.pandas, /^(Pandas Series|Dataframes in Pandas)/)],
  "1-pandas-clean": [M(YT.pandas, /^(Missing Data|Finding Data)/)],
  "1-pandas-agg": [M(YT.pandas, /^(Merging|GroupBy|Pivot Tables)/)],
  "1-viz-matplotlib": [M(YT.dataviz, /^Matplotlib/)],
  "1-viz-seaborn": [M(YT.dataviz, /^(Distribution plots|categorical plots|Matrix plots|Regression plots)/)],
  "1-viz-eda": [M(YT.dataviz, /^IPL project/)],
  "1-pydantic-models": [
    M(YT.fastapi, /^(Pydantic Fundamentals|Creating Pydantic Base Models|Adding Field Constraints)/),
    M(YT.pydantic, /^(Why is Pydantic used|How does Pydantic Works)/),
  ],
  "1-pydantic-nested": [
    M(YT.fastapi, /^(Custom Validation using @field_validator|Dynamic Grade Calculation)/),
    M(YT.pydantic, /^(Field Validator|Model Validator|Computed Fields|Nested Models)/),
  ],
  "1-pydantic-structured": [
    M(YT.llm, /^Structured Outputs/),
    M(YT.fastapi, /^(Full API Rewrite: Pydantic|Formatting Responses with response_model)/),
    M(YT.genai1, /^Pydantic for AI Agents/),
  ],
  // Tools
  "2-git-basics": [M(YT.git, /^(What Is Git|How Git Works|Hands-on Git Commands|Git Scenario 1|Ignoring Files)/)],
  "2-git-branching": [M(YT.git, /^(Branching in Git|Resolving Merge Conflicts|Stashing in Git|Git Rebase)/)],
  "2-git-prs": [M(YT.git, /^(Using GitHub to Host|Git Scenario 2|Modern Git Workflow)/)],
  "2-linux-nav": [M(YT.linux, /^(Linux Basic Commands|File Management|Users and Groups)/)],
  "2-linux-pipes": [M(YT.linux, /^(Pro Linux Commands|Advanced Linux Commands)/)],
  "2-react-jsx": [W(YT.react)],
  "2-react-hooks": [W(YT.react)],
  "2-react-api": [W(YT.react)],
  // Backend
  "3-fastapi-routes": [M(YT.fastapi, /^(Writing Your First FastAPI Endpoint|Path Parameters|Customizing Path Parameters|Introduction to Query Parameters|Filtering Data|Sorting Data|Implementing Pagination)/)],
  "3-fastapi-models": [M(YT.fastapi, /^(Building CRUD: Request Body|Full API Rewrite|Formatting Responses with response_model)/)],
  "3-fastapi-async": [M(YT.fastapi, /^Managing Database Sessions/), M(YT.genai1, /^Asynchronous Programming/)],
  "3-rest-design": [W(YT.rest), M(YT.fastapi, /^What is an API/)],
  "3-rest-methods": [M(YT.fastapi, /^(HTTP Methods Overview|Understanding HTTP Status Codes)/), W(YT.rest)],
  "3-rest-json": [M(YT.fastapi, /^(Loading JSON Data|Path Parameters & Error Handling)/), W(YT.rest)],
  "3-auth-apikeys": [M(YT.auth, /^(What is Authentication|How Authentication System Works|Registering User)/)],
  "3-auth-jwt": [M(YT.auth, /^(Identifying User from Request|Access Token & Refresh Token Working|Implementing Access Token)/)],
  "3-kafka-topics": [M(YT.kafka, /^(Problem Statement|Architecture of Kafka)/)],
  "3-kafka-prod-cons": [M(YT.kafka, /^Consumer Groups/)],
  "3-kafka-events": [M(YT.kafka, /^(How Kafka Solves|Kafka with Node)/)],
  "3-ws-basics": [M(YT.websocket, /^(Request Response Cycle|Problem of Real Time|WebSockets - Full Duplex)/)],
  "3-sse-streaming": [M(YT.websocket, /^(Polling|SSE)/), M(YT.llm, /^Calling LLM APIs/)],
  // Databases
  "4-sql-joins": [M(YT.sql, /^(SQL Basics|Basic CRUD|Clauses in SQL|Operators in SQL|Joins)/)],
  "4-sql-agg": [M(YT.sql, /^Aggregation Function/)],
  "4-sql-indexes": [M(YT.sql, /^(Constraints in SQL|Relationships|One to One|One to Many|Many to many)/)],
  "4-vdb-embeddings": [W(YT.vectordb)],
  "4-vdb-similarity": [W(YT.vectordb)],
  "4-vdb-filter": [W(YT.vectordb)],
  // ML, DL, LLMs
  "5-ml-sup": [M(YT.ml, /^(AI Vs ML|Regression And Classification|K Means)/)],
  "5-ml-overfit": [M(YT.ml, /^Bias And Variance/)],
  "5-ml-sklearn": [M(YT.ml, /^(Linear Regression Practical|Practical Implementation Of Deicsion|Clustering Practical)/)],
  "5-dl-nn": [M(YT.dl, /^(Introduction To Perceptron|Working Of Perceptron|Different types Of Activation|Practical Implementation OF ANN)/)],
  "5-dl-backprop": [M(YT.dl, /^(Forward Propogation|Chain Rule|Vanishing Gradient|Different types Of Loss|Different type Of Optimizers)/)],
  "5-llm-arch": [M(YT.llm, /^How LLMs Work/)],
  "5-llm-params": [M(YT.llm, /^(How LLMs Work|Prompting Fundamentals)/)],
  "5-llm-prompt": [M(YT.llm, /^(Prompting Fundamentals|Prompting Techniques)/)],
  "5-llm-apis": [M(YT.llm, /^(Calling LLM APIs|Structured Outputs|Understanding OpenAI Response)/)],
  "5-genai1-foundations": [M(YT.llm, /^Calling LLM APIs/), M(YT.genai1, /^(Evolution from LLMs|Agentic AI Explained)/)],
  "5-genai1-rag": [M(YT.genai2, /^Implement RAG/)],
  "5-genai2-tools": [M(YT.llm, /^Tool Calls/), M(YT.genai2, /^How to Integrate Tools/)],
  "5-genai2-agents": [M(YT.genai1, /^(Agentic AI Explained|Building End-to-End)/), M(YT.genai2, /^(Why Persistence|Build Permanent Chat Persistence)/)],
  "5-genai2-frameworks": [M(YT.genai1, /^(What is LangGraph|Understanding LangGraph|Build Sequential|Implement Parallel|Build Conditional|Build Iterative)/), M(YT.genai3, /^(What is MCP|Build a Full Multi Agent AI App with MCP)/)],
  "5-genai3-evals": [M(YT.genai3, /^AI Agent Evaluation/)],
  "5-genai3-guardrails": [M(YT.genai3, /^Guardrails/), M(YT.genai2, /^Monitor Your Agentic Chatbot/)],
  "5-genai3-deploy": [M(YT.fastapi, /^(Containerization with Docker|Cloud Deployment on Render)/), M(YT.genai2, /^(Agentic Chatbot CI\/CD|Deploy Agentic AI Chatbot on Render)/)],
  // Aptitude
  "6-apt-quant": [M(YT.aptitude, /^(Percentage|Ration|Simple Interest|Compound Interest|Profit and Loss|Average)/)],
  // Topics added from the tutor notes
  "tutor-docker": [M(YT.fastapi, /^Containerization with Docker/), M(YT.genai2, /^Agentic Chatbot CI\/CD/)],
  "tutor-cloud": [M(YT.fastapi, /^Cloud Deployment on Render/), M(YT.genai2, /^(Agentic Chatbot CI\/CD|Deploy Agentic AI Chatbot on Render)/)],
  "tutor-cicd": [M(YT.genai2, /^Agentic Chatbot CI\/CD/)],
};
