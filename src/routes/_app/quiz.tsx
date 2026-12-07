import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/pages/quiz";

// la pagina sta in components/pages: questo file tiene solo la rotta, così il suo codice si scarica quando la apri
export const Route = createFileRoute("/_app/quiz")({ component: Page });
