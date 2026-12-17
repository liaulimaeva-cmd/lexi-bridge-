import { createFileRoute } from "@tanstack/react-router";
import { AiSetup } from "@/components/lexi/ai-setup";
export const Route = createFileRoute("/dev-setup")({ ssr: false, component: () => <AiSetup /> });
