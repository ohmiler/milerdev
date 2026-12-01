// Topic (tag) names as the catalog shows them. Admins have saved some in lower case ("javascript"),
// so the usual spelling of a well-known technology is shown instead. A name with any capital letter
// is taken as the admin's own spelling and shown as it is.
const KNOWN_SPELLINGS: Record<string, string> = {
  ai: 'AI',
  css: 'CSS',
  figma: 'Figma',
  git: 'Git',
  html: 'HTML',
  javascript: 'JavaScript',
  js: 'JavaScript',
  mysql: 'MySQL',
  nextjs: 'Next.js',
  'next.js': 'Next.js',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  php: 'PHP',
  python: 'Python',
  react: 'React',
  reactjs: 'React',
  sql: 'SQL',
  tailwind: 'Tailwind CSS',
  tailwindcss: 'Tailwind CSS',
  typescript: 'TypeScript',
};

export function displayTopicName(name: string): string {
  const trimmed = name.trim();
  if (/[A-Z]/.test(trimmed)) return trimmed;
  return KNOWN_SPELLINGS[trimmed.toLowerCase()] ?? trimmed;
}
