import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Não usamos proxy/rewrites para evitar o limite de 10MB do Next.js middleware.
  // O frontend chama o backend diretamente em http://localhost:3001
};

export default nextConfig;
