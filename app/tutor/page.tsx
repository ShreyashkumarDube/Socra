import { redirect } from "next/navigation";
import { cleanTopicName, topicError } from "@/lib/topic";
import TutorChat from "./tutor-chat";

type Props = {
  searchParams: Promise<{ topic?: string | string[]; session?: string | string[]; mode?: string | string[] }>;
};

export default async function TutorPage({ searchParams }: Props) {
  const { topic, session, mode } = await searchParams;
  if (typeof topic !== "string" || topicError(topic)) redirect("/");

  const normalizedTopic = cleanTopicName(topic);
  const review = mode === "review";
  const sessionKey = JSON.stringify([normalizedTopic, typeof session === "string" ? session : null, review]);
  return <TutorChat key={sessionKey} topic={normalizedTopic} review={review} />;
}
