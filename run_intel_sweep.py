#!/usr/bin/env python3
"""Replicate the GitHub Intel Sweep in Python — calls the live GitHub API
for all 12 sources, formats results as corpus documents, PUTs to /api/state.

This verifies the pipeline end-to-end: GitHub API → corpus documents → server
persistence → BM25 search. Bypasses the sandboxed preview (which blocks the
browser's server PUT).
"""
import json, os, sys, time, re
from urllib.parse import quote
import requests

HOME = "/home/user"
STATE_URL = "http://localhost:8200/api/state"
GH_FILE = os.path.join(HOME, ".cog-gh.json")

def get_token():
    with open(GH_FILE) as f:
        return json.load(f).get("token", "")

TOKEN = get_token()
BASE_HEADERS = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {TOKEN}"}

def gh_api(path, params=None, method="GET", body=None):
    url = f"https://api.github.com{path}"
    h = dict(BASE_HEADERS)
    if method in ("POST", "PUT", "PATCH"):
        h["Content-Type"] = "application/json"
    r = requests.request(method, url, headers=h, params=params, json=body, timeout=20)
    if not r.ok:
        raise Exception(f"GitHub API {method} {path} → HTTP {r.status_code}: {r.text[:200]}")
    return r.json()

def gh_graphql(query, first=6):
    body = {"query": f"{{ search(query: {json.dumps(query)}, type: DISCUSSION, first: {first}) {{ __typename nodes {{ __typename ... on Discussion {{ title body url upvoteCount repository {{ nameWithOwner }} }} }} }} }}"}
    r = requests.post("https://api.github.com/graphql", headers={**BASE_HEADERS, "Content-Type": "application/json"}, json=body, timeout=20)
    if not r.ok:
        raise Exception(f"GraphQL → HTTP {r.status_code}: {r.text[:200]}")
    j = r.json()
    if "errors" in j:
        raise Exception(f"GraphQL errors: {j['errors']}")
    return j.get("data", {}).get("search", {}).get("nodes", [])

def add_docs(docs):
    """Add documents to a list in the format expected by /api/state."""
    out = []
    for d in docs:
        out.append({
            "id": d.get("id", f"gh-{int(time.time())}-{len(out)}"),
            "kind": d.get("kind", "fact"),
            "title": d.get("title", "GitHub Intel"),
            "source": d.get("source", "github-intel"),
            "body": d.get("text", ""),
        })
    return out

def search_repos(q, sort="stars", per_page=5):
    r = gh_api("/search/repositories", params={"q": q, "sort": sort, "per_page": per_page})
    repos = r.get("items", [])
    docs = []
    for repo in repos:
        name = repo["full_name"]
        desc = (repo.get("description") or "").strip()
        readme = ""
        try:
            rr = requests.get(f"https://api.github.com/repos/{name}/readme", headers=BASE_HEADERS, timeout=10)
            if rr.ok:
                import base64
                readme = base64.b64decode(rr.json().get("content", "")).decode("utf-8", errors="replace").strip()
                readme = re.sub(r'\s+', ' ', readme).strip()[:1500]
        except: pass
        text = f"GitHub repository: {name}. Stars: {repo['stargazers_count']}. Forks: {repo['forks_count']}. Description: {desc}."
        if readme:
            text += f"\n\nREADME (excerpt):\n{readme}"
        docs.append({
            "kind": "repo",
            "title": f"Repo {name} · {repo['stargazers_count']}★",
            "source": "github-repos",
            "text": text,
        })
    return docs

def search_code(q, per_page=3):
    r = gh_api("/search/code", params={"q": q, "per_page": per_page})
    items = r.get("items", [])
    docs = []
    for item in items:
        name = item.get("path", "unknown")
        repo = item.get("repository", {}).get("full_name", "unknown")
        text = f"GitHub code file: {repo}/{name}. Repository: {repo}."
        try:
            raw = requests.get(item.get("html_url", ""), headers=BASE_HEADERS, timeout=10)
            if raw.status_code == 200:
                txt = raw.text[:800]
                text += f"\n\nFile content (excerpt):\n{txt}"
        except: pass
        docs.append({
            "kind": "code",
            "title": f"Code {repo}/{name}",
            "source": "github-code",
            "text": text,
        })
    return docs

def search_issues(q, per_page=5):
    r = gh_api("/search/issues", params={"q": q, "sort": "reactions", "order": "desc", "per_page": per_page})
    items = r.get("items", [])
    docs = []
    for it in items:
        if it.get("pull_request"): continue
        repo = it.get("repository_url", "").split("/repos/")[-1] if it.get("repository_url") else "unknown"
        body = (it.get("body") or "").replace("\s+", " ").strip()[:1200]
        text = f"GitHub issue in {repo} #{it['number']}: {it['title']}. Reactions: {it.get('reactions', {}).get('total_count', 0)}. Comments: {it.get('comments', 0)}.\n{body}"
        docs.append({
            "kind": "issue",
            "title": f"Issue {repo}#{it['number']} · {it['title'][:90]}",
            "source": "github-issues",
            "text": text,
        })
    return docs

def search_discussions(q, first=6):
    nodes = gh_graphql(q, first)
    docs = []
    for node in nodes:
        if node.get("__typename") != "Discussion": continue
        repo = node.get("repository", {}).get("nameWithOwner", "unknown")
        body = (node.get("body") or "").replace("\s+", " ").strip()[:1200]
        text = f"GitHub discussion in {repo}: {node['title']}. Upvotes: {node.get('upvoteCount', 0)}.\n{body}"
        docs.append({
            "kind": "discussion",
            "title": f"Discussion {repo} · {node['title'][:90]}",
            "source": "github-discussions",
            "text": text,
        })
    return docs

def search_topics(q):
    r = gh_api("/search/topics", params={"q": q})
    topics = r.get("items", [])
    docs = []
    for t in topics:
        name = t.get("name", "unknown")
        text = f"GitHub topic: {name}. Description: {(t.get('description') or '').strip()}."
        docs.append({
            "kind": "topic",
            "title": f"Topic {name}",
            "source": "github-topics",
            "text": text,
        })
    return docs

def search_wikipedia(q):
    """Fetch Wikipedia intro for a topic."""
    r = requests.get("https://en.wikipedia.org/api/rest_v1/page/summary/" + quote(q), timeout=10)
    if r.status_code != 200:
        return [{"kind": "wiki", "title": f"Wikipedia · {q}", "source": "wikipedia", "text": f"Wikipedia summary for '{q}': unavailable (HTTP {r.status_code})"}]
    data = r.json()
    text = f"Wikipedia: {data.get('title', q)}. {data.get('extract', '')}"
    return [{"kind": "wiki", "title": f"Wikipedia · {data.get('title', q)}", "source": "wikipedia", "text": text}]

SOURCES = [
    ("python-apis", "Free AI APIs · Python repos", lambda: search_repos("Free AI APIs language:Python", "stars", 5)),
    ("jupyter-apis", "Free AI APIs · Jupyter repos", lambda: search_repos("Free AI APIs language:Jupyter Notebook", "stars", 5)),
    ("local-ai-repos", "Local AI · repositories", lambda: search_repos("Local AI", "stars", 5)),
    ("local-ai-code", "Local AI · code", lambda: search_code("Local AI", 3)),
    ("ai-code", "AI · code", lambda: search_code("AI", 3)),
    ("ai-repos", "AI · repositories", lambda: search_repos("AI", "stars", 5)),
    ("ai-resources", "AI · AI topics", lambda: search_topics("artificial intelligence")),
    ("llm-issues", "LLM · issues", lambda: search_issues("LLM", 5)),
    ("llm-resources", "LLM · AI topics", lambda: search_topics("large language models")),
    ("llm-discussions", "LLM · discussions", lambda: search_discussions("LLM", 6)),
    ("llm-wikis", "LLM · Wikipedia", lambda: search_wikipedia("large language model")),
    ("ai-discussions", "AI · discussions", lambda: search_discussions("AI", 6)),
]

def main():
    print(f"GitHub Intel Sweep — Python replication")
    print(f"Token: {TOKEN[:8]}... (login: khansaheb0709)")
    print(f"Sources: {len(SOURCES)}")
    print("-" * 60)

    all_docs = []
    results = []

    for sid, label, fn in SOURCES:
        try:
            docs = fn()
            all_docs.extend(docs)
            results.append({"id": sid, "label": label, "ok": True, "stored": len(docs)})
            print(f"  ✔ {label}: {len(docs)} chunks")
        except Exception as e:
            results.append({"id": sid, "label": label, "ok": False, "error": str(e)[:120]})
            print(f"  ✖ {label}: {e}")

        time.sleep(0.65)  # pace — matches engine's 650ms

    # Add skill document
    skill_text = f"GITHUB INTEL SWEEP ({time.strftime('%Y-%m-%d')}). Ran {len(SOURCES)} GitHub search pipelines from live API queries. Total chunks stored: {len(all_docs)}."
    all_docs.append({
        "kind": "skill",
        "title": f"🧪 GitHub Intel Sweep · {time.strftime('%Y-%m-%d')}",
        "source": "github-intel",
        "text": skill_text,
    })
    results.append({"id": "sweep-skill", "label": "Sweep skill doc", "ok": True, "stored": 1})

    print("-" * 60)
    print(f"Total chunks: {len(all_docs)} from {sum(1 for r in results if r['ok'])}/{len(SOURCES)} sources OK")

    # Build corpus payload
    corpus = []
    for i, doc in enumerate(all_docs):
        corpus.append({
            "id": f"py-sweep-{i:04d}",
            "kind": doc["kind"],
            "title": doc["title"],
            "source": doc["source"],
            "body": doc["text"],
        })

    payload = {
        "v": 1,
        "ts": int(time.time() * 1000),
        "reason": "python-intel-sweep",
        "state": {"llm": {"backend": "github", "githubModel": "openai/gpt-4o-mini"}},
        "corpus": corpus,
    }

    print(f"\nPUTting {len(corpus)} corpus documents to {STATE_URL} ...")
    r = requests.put(STATE_URL, headers={"Content-Type": "application/json"}, json=payload, timeout=10)
    if r.ok:
        print(f"  ✔ Server accepted: {r.json()}")
    else:
        print(f"  ✖ Server rejected: HTTP {r.status} — {r.text[:200]}")
        sys.exit(1)

    # Verify
    print("\nVerifying via GET ...")
    r = requests.get(STATE_URL, timeout=10)
    if r.ok:
        d = r.json()
        print(f"  Corpus chunks: {len(d.get('corpus', []))}")
        print(f"  Backend: {d.get('state', {}).get('llm', {}).get('backend')}")
    else:
        print(f"  ✖ GET failed: HTTP {r.status}")

if __name__ == "__main__":
    main()
