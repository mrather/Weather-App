import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship the RAG knowledge base + embeddings index with the trend API route.
  outputFileTracingIncludes: {
    "/api/trend": ["./data/knowledge/**", "./data/rag/**"],
  },
};

export default nextConfig;
