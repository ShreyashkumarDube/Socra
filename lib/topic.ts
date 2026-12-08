export const maxTopicLength = 100;

export function cleanTopicName(topic: string): string {
  return topic.trim().replace(/\s+/g, " ");
}

export function topicKey(topic: string): string {
  return cleanTopicName(topic).toLowerCase();
}

export function newTutorUrl(topic: string, mode?: "review"): string {
  const params = new URLSearchParams({ topic: cleanTopicName(topic), session: crypto.randomUUID() });
  if (mode) params.set("mode", mode);
  return `/tutor?${params}`;
}

export function topicError(topic: string): string | null {
  if (!topic.trim()) return "Enter a topic to get started.";
  if (topic.length > maxTopicLength) return `Keep your topic to ${maxTopicLength} characters or fewer.`;
  return null;
}
