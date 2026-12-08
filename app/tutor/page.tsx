import { redirect } from "next/navigation";
import { cleanTopicName, topicError } from "@/lib/topic";
import TutorChat from "./tutor-chat";

type Props = {
  searchParams: Promise<{ topic?: string | string[]; session?: string | string[] }>;
};

export default async function TutorPage({ searchParams }: Props) {
  const { topic, session } = await searchParams;
  if (typeof topic !== "string" || topicError(topic)) redirect("/");

  const normalizedTopic = cleanTopicName(topic);
  const sessionKey = JSON.stringify([normalizedTopic, typeof session === "string" ? session : null]);
  return <TutorChat key={sessionKey} topic={normalizedTopic} />;
}
