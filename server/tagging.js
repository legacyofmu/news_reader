function extractTagsFromText(text) {
  const s = String(text || "").toLowerCase();
  const tags = new Set();

  const add = (t) => tags.add(t);

  if (/(ai|artificial intelligence|machine learning|llm|large language model)/i.test(s)) add("ai");
  if (/(python)/i.test(s)) add("python");
  if (/(go|golang)/i.test(s)) add("go");
  if (/(rust)/i.test(s)) add("rust");
  if (/(r language|\br\b|\brstudio\b)/i.test(s)) add("r");

  if (/(programming language|compiler|language design)/i.test(s)) add("programming-language");
  if (/(software development|programming|engineering|backend|frontend|devops)/i.test(s))
    add("software-development");

  return Array.from(tags);
}

function withTags(items, getText) {
  return items.map((it) => {
    const tags = extractTagsFromText(getText(it));
    return { ...it, tags };
  });
}

module.exports = {
  extractTagsFromText,
  withTags,
};

