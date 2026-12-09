# AI Engineer playlist

Generated from `src/data/roadmaps/ai.json` by `node scripts/convert-roadmaps.mjs`. Do not edit by hand.
Titles, channels, durations and chapters were read from YouTube on 2026-12-08. I did not watch the videos,
so "covers" means the title and chapter list say it covers.

**22 videos, 104.0 hours.** Core and skim videos: 17, 91.1 hours.
Optional videos are never suggested by the app. Roles: **core** = watch it, **skim** = watch fast for the ideas, **optional** = only if you want.

## Phase 1: Python, Git, SQL, FastAPI

- **[Python full course](https://www.youtube.com/watch?v=_aWbUudZ5Yo)** (core, 11h 35m, Sheryians AI School). Core Python. Skip chapters you already know.
- **[Git and GitHub (Hindi)](https://www.youtube.com/watch?v=AB3J8ufDYHQ)** (core, 2h 31m, CodeWithHarry). Hindi. Needed before any project goes on GitHub.
- **[REST API primer](https://www.youtube.com/watch?v=-58TX3yCHI4)** (core, 1h 11m, upGrad). Short primer before FastAPI. It mentions JavaScript, so focus on the HTTP ideas.
- **[FastAPI full course (Pydantic, Postgres, Docker)](https://www.youtube.com/watch?v=pGQfWLN2tMY)** (core, 8h 37m, Sheryians AI School). Also teaches Pydantic (2:29:30), SQLAlchemy with PostgreSQL (5:12:30), Docker (7:44:10) and a Render deploy (8:13:15).
- **[SQL in one shot](https://www.youtube.com/watch?v=p1epCuYb5OQ)** (core, 5h 18m, Sheryians AI School). Joins, aggregations and window functions.
- **[Linux and Bash (Hindi)](https://www.youtube.com/watch?v=e01GGTKmtpc)** (core, 5h 45m, TrainWithShubham). Hindi. Permissions, pipes and scripting.
- **[Authentication: JWT and refresh tokens (Node)](https://www.youtube.com/watch?v=pkKn8q5AvsY)** (skim, 2h 43m, Sheryians Coding School). Built with Node and Express, not Python. Learn the ideas, then redo them in FastAPI.
- **[Pydantic crash course](https://www.youtube.com/watch?v=lRArylZCeOs)** (optional, 1h 25m, CampusX). Mostly repeats the Pydantic section inside the FastAPI video. Watch it only to go deeper.
- **[Kafka crash course (Node)](https://www.youtube.com/watch?v=ZJJHm_bd9Zo)** (optional, 1h 17m, Piyush Garg). Queues and events. It ends with Node.js. Optional for your Python stack.
- **[React crash course](https://www.youtube.com/watch?v=Xe8CkYZvCig)** (optional, 1h 20m, Sheryians Coding School). Demo UIs only. Bonus.
- **No video yet**: Bash scripting and environment variables. No video yet. The Linux video covers commands, not scripts.
- **No video yet**: OAuth2 and role-based access. No video yet. The authentication video covers tokens and OTP, not OAuth2.
- **No video yet**: SQL window functions and CTEs. No video yet. The SQL video has no chapter on them.
- **No video yet**: Testing, logging, retries, caching and rate limiting. Learn pytest, logging, retry with backoff, caching and rate limits from the library docs.
- **Build checkpoint: a small API on GitHub.** A FastAPI service with Postgres and JWT login, a few pytest tests and a README, pushed to GitHub.

## Phase 2: LLM APIs, prompting, tool calling

- **[WebSockets vs polling vs SSE](https://www.youtube.com/watch?v=WS352jTTkPU)** (skim, 0h 27m, Piyush Garg). Short. SSE is how LLM tokens stream to a browser. The examples mix Node and Python.
- **[LLM fundamentals](https://www.youtube.com/watch?v=YHNi88FaGug)** (core, 1h 13m, Harish Neel | AI). Tokens, context window, prompting, few-shot, chain-of-thought, OpenAI and Anthropic APIs, streaming, structured outputs and tool calls.
- **Build checkpoint: an LLM caller.** A script or endpoint that calls two LLM APIs, streams the answer and returns JSON validated with Pydantic, including one tool call.

## Phase 3: RAG

- **[Vector databases (Chroma, Pinecone, Weaviate)](https://www.youtube.com/watch?v=8KrTO9bS91s)** (core, 1h 55m, DSwithBappy). No chapter list, so scrub through it.
- In other videos: A RAG pipeline end to end. Part 2 of the agent course builds one inside a LangGraph chatbot. It needs the LangGraph basics from part 1 first. [RAG in an agentic chatbot 5:23:25](https://www.youtube.com/watch?v=YIv_GDxJqbA&t=19405s)
- **No video yet**: Document parsing and chunking. No video yet. Cover PDF and HTML parsing, then fixed, recursive and structure-aware chunking.
- **No video yet**: Hybrid search (BM25 plus vectors). No video yet.
- **No video yet**: Reranking. No video yet.
- **Build checkpoint: a RAG app over your own files.** A RAG app over your own PDFs that cites its sources and says it does not know when the answer is not in them.

## Phase 4: ML basics

- **[NumPy](https://www.youtube.com/watch?v=Utgwk0r9Zq4)** (core, 2h 00m, Sheryians AI School). Prerequisite for the ML videos.
- **[Pandas](https://www.youtube.com/watch?v=QUaSmqBeR9w)** (core, 2h 23m, Sheryians AI School). Prerequisite for the ML videos.
- **[Machine learning in 6 hours](https://www.youtube.com/watch?v=JxgmHe2NyeY)** (core, 6h 37m, Krish Naik). Long. Start with supervised vs unsupervised, overfitting and metrics.
- **No video yet**: ML metrics: accuracy, precision, recall, F1, ROC-AUC. No video yet. The ML video has no chapter on evaluation metrics.
- **[Deep learning in 5 hours](https://www.youtube.com/watch?v=d2kxUVwWWwU)** (core, 5h 42m, Krish Naik). Neural networks and backprop. After ML basics.
- **No video yet**: PyTorch tensors and the training loop. No video yet.
- **[Matplotlib and Seaborn](https://www.youtube.com/watch?v=-jTD74eEy2I)** (optional, 2h 35m, Sheryians AI School). Useful for data work, not on the critical path.
- **Build checkpoint: a trained and evaluated model.** A notebook that trains a scikit-learn model with a train, validation and test split, reports accuracy, precision, recall and F1, and ends with a short written conclusion.

## Phase 5: Agents, MCP, LangGraph

- **[Agentic AI with LangGraph, part 1: agents, LangChain, workflows](https://www.youtube.com/watch?v=4RtKGasvNC0)** (core, 11h 35m, DSwithBappy). Async, Pydantic, single and multi-agent systems with LangChain, then LangGraph workflows. No RAG or chunking here.
- **[Agentic AI with LangGraph, part 2: chatbot, memory, tools, RAG, deployment](https://www.youtube.com/watch?v=YIv_GDxJqbA)** (core, 10h 50m, DSwithBappy). Memory, tools, RAG (5:23:25), human-in-the-loop (6:19:10), Docker with GitHub Actions on AWS (7:15:21) and a Render deploy (8:20:48).
- **[Agentic AI with LangGraph, part 3: multi-agent, guardrails, MCP, evals](https://www.youtube.com/watch?v=GNkqbA9aDao)** (core, 10h 33m, DSwithBappy). Guardrails (3:08:31), MCP (6:09:06) and agent evaluation (9:34:03).
- **Build checkpoint: an agent with tools.** An agent with at least two tools, memory and a human approval step, with a README and an architecture diagram.

## Phase 6: Evals, observability, guardrails

- **No video yet**: RAG evals, golden dataset and LLM-as-judge. No video yet. Build 50 or more hand-labeled questions, then measure recall@k, faithfulness and correctness.
- In other videos: Guardrails and agent evaluation. Covered by chapters in part 3 of the agent course. [Guardrails 3:08:31](https://www.youtube.com/watch?v=GNkqbA9aDao&t=11311s), [Agent evaluation 9:34:03](https://www.youtube.com/watch?v=GNkqbA9aDao&t=34443s)
- **Build checkpoint: an eval report.** A golden set of 50 or more labeled questions for your RAG app, an eval script and a report with recall@k and faithfulness.

## Phase 7: Deployment

- In other videos: Docker, CI/CD and one cloud. Covered by chapters in other videos. [Docker and Docker Compose 7:44:10](https://www.youtube.com/watch?v=pGQfWLN2tMY&t=27850s), [Docker, GitHub Actions and AWS 7:15:21](https://www.youtube.com/watch?v=YIv_GDxJqbA&t=26121s), [Deploy on Render 8:20:48](https://www.youtube.com/watch?v=YIv_GDxJqbA&t=30048s)
- **Build checkpoint: a live deployment.** Your RAG or agent app running from a Docker image, with a GitHub Actions workflow and a public URL.

## Phase 8: Fine-tuning

- **No video yet**: Fine-tuning: LoRA, QLoRA, PEFT and TRL. No video yet. First learn when to prompt, use RAG or fine-tune.
- **Build checkpoint: a small fine-tune.** A small LoRA fine-tune compared with plain prompting on the same test questions.

## Continuous: Forward Deployed Engineer skills and interview prep

- **[Aptitude for placements](https://www.youtube.com/watch?v=rRABH8uiGDU)** (optional, 6h 17m, The Coding Icons). Not part of the AI roadmap. Do it before placement interviews.
- **Build checkpoint: a client-ready write-up.** A one-page summary, an architecture diagram and a 5 minute demo that a non-technical person can follow.

## Problems found in the original list

1. **The tracker's "Gen AI Part 1/2/3" labels were wrong.** It said part 1 is "foundations, chunking, RAG", part 2 is "tool calling, agents, frameworks" and part 3 is "evals, guardrails, deployment". The chapter lists show one LangGraph agent course:
   part 1 is agents, LangChain and LangGraph workflows with no RAG; part 2 is a chatbot with memory, tools, RAG and deployment; part 3 is multi-agent work, guardrails, MCP and agent evaluation.
   The topic groups in this app were renamed to match. The tracker folder itself was not changed.
2. **Authentication, Kafka and parts of the WebSocket video use Node.js.** Your stack is Python, so they are marked skim or optional.
3. **The separate Pydantic video mostly repeats a section of the FastAPI video**, so it is optional.
4. **The three agent-course videos are each over 10 hours.** Use the chapter timestamps instead of watching straight through.

## Not checked

Whether the videos are current, accurate or well taught, and whether the libraries they use still work as shown.
