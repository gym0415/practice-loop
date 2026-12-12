const GRADES = [
  {
    id: "K",
    label: "Kindergarten",
    sheetSize: 6,
    topics: [
      { id: "counting", label: "Counting", blurb: "Count objects and find 1 more or 1 less" },
      { id: "comparing", label: "Comparing numbers", blurb: "Which number is more" },
      { id: "shapes", label: "Shapes", blurb: "Circles, triangles, squares, and rectangles" },
      { id: "addition", label: "Addition", blurb: "Add within 5" },
      { id: "subtraction", label: "Subtraction", blurb: "Subtract within 5" },
    ],
    skills: [
      { id: "k-count", topicId: "counting", name: "Counting objects to 10" },
      { id: "k-more-less", topicId: "counting", name: "One more and one less" },
      { id: "k-compare", topicId: "comparing", name: "Compare numbers to 10" },
      { id: "k-shapes", topicId: "shapes", name: "Name the shape" },
      { id: "k-add", topicId: "addition", name: "Addition within 5" },
      { id: "k-sub", topicId: "subtraction", name: "Subtraction within 5" },
    ],
  },
  {
    id: "1",
    label: "Grade 1",
    sheetSize: 8,
    topics: [
      { id: "addition", label: "Addition", blurb: "Add within 20" },
      { id: "subtraction", label: "Subtraction", blurb: "Subtract within 20" },
      { id: "place-value", label: "Place value", blurb: "Tens and ones" },
      { id: "comparing", label: "Comparing numbers", blurb: "Compare numbers to 100" },
      { id: "word-problems", label: "Word problems", blurb: "Add and subtract within 20 in a short story" },
      { id: "measurement", label: "Measurement", blurb: "Which length is longer" },
    ],
    skills: [
      { id: "g1-add-10", topicId: "addition", name: "Addition within 10" },
      { id: "g1-add-20", topicId: "addition", name: "Addition within 20" },
      { id: "g1-sub-10", topicId: "subtraction", name: "Subtraction within 10" },
      { id: "g1-sub-20", topicId: "subtraction", name: "Subtraction within 20" },
      { id: "g1-place", topicId: "place-value", name: "Tens and ones" },
      { id: "g1-compare", topicId: "comparing", name: "Compare numbers to 100" },
      { id: "g1-word", topicId: "word-problems", name: "Word problems within 20" },
      { id: "g1-length", topicId: "measurement", name: "Which is longer" },
    ],
  },
  {
    id: "2",
    label: "Grade 2",
    sheetSize: 8,
    topics: [
      { id: "addition", label: "Addition", blurb: "Add within 100, with and without regrouping" },
      { id: "subtraction", label: "Subtraction", blurb: "Subtract within 100, with and without regrouping" },
      { id: "place-value", label: "Place value", blurb: "Hundreds, tens, and ones" },
      { id: "skip-counting", label: "Skip counting", blurb: "Count by 2s, 5s, and 10s" },
      { id: "word-problems", label: "Word problems", blurb: "Add and subtract within 100 in a short story" },
      { id: "measurement", label: "Measurement", blurb: "Centimeters, time to five minutes, and cents" },
    ],
    skills: [
      { id: "g2-add-100", topicId: "addition", name: "Addition within 100" },
      { id: "g2-add-regroup", topicId: "addition", name: "Addition within 100 with regrouping" },
      { id: "g2-sub-100", topicId: "subtraction", name: "Subtraction within 100" },
      { id: "g2-sub-regroup", topicId: "subtraction", name: "Subtraction within 100 with regrouping" },
      { id: "g2-place", topicId: "place-value", name: "Hundreds, tens, and ones" },
      { id: "g2-skip", topicId: "skip-counting", name: "Skip count by 2s, 5s, and 10s" },
      { id: "g2-word-100", topicId: "word-problems", name: "Word problems within 100" },
      { id: "g2-measure", topicId: "measurement", name: "Centimeters, time, and cents" },
    ],
  },
  {
    id: "3",
    label: "Grade 3",
    sheetSize: 10,
    topics: [
      { id: "multiplication", label: "Multiplication", blurb: "Facts and one-digit multiplication" },
      { id: "division", label: "Division", blurb: "Facts and remainders" },
      { id: "place-value", label: "Place value", blurb: "Thousands, hundreds, tens, and ones" },
      { id: "fractions", label: "Fractions", blurb: "Unit fractions" },
      { id: "measurement", label: "Measurement", blurb: "Elapsed time and perimeter" },
      { id: "word-problems", label: "Word problems", blurb: "Stories with multiplication and division" },
    ],
    skills: [
      { id: "g3-mult-facts", topicId: "multiplication", name: "Multiplication facts" },
      { id: "g3-mult", topicId: "multiplication", name: "Multiplication within 100" },
      { id: "g3-div", topicId: "division", name: "Division facts" },
      { id: "g3-div-rem", topicId: "division", name: "Division with a remainder" },
      { id: "g3-place", topicId: "place-value", name: "Place value to thousands" },
      { id: "g3-frac", topicId: "fractions", name: "Unit fractions" },
      { id: "g3-measure", topicId: "measurement", name: "Elapsed time and perimeter" },
      { id: "g3-word", topicId: "word-problems", name: "Multiplication and division stories" },
    ],
  },
  {
    id: "4",
    label: "Grade 4",
    sheetSize: 10,
    topics: [
      { id: "multiplication", label: "Multiplication", blurb: "Two-digit multiplication" },
      { id: "division", label: "Division", blurb: "Division of larger numbers" },
      { id: "fractions", label: "Fractions", blurb: "Equivalent fractions and like denominators" },
      { id: "decimals", label: "Decimals", blurb: "Tenths and hundredths" },
      { id: "place-value", label: "Place value", blurb: "Place value through hundred thousands" },
      { id: "word-problems", label: "Word problems", blurb: "Word problems with larger numbers" },
      { id: "measurement", label: "Measurement", blurb: "Perimeter and converting units" },
    ],
    skills: [
      { id: "g4-mult", topicId: "multiplication", name: "Two-digit multiplication" },
      { id: "g4-div", topicId: "division", name: "Division of larger numbers" },
      { id: "g4-frac-eq", topicId: "fractions", name: "Equivalent fractions" },
      { id: "g4-frac-add", topicId: "fractions", name: "Add fractions with the same denominator" },
      { id: "g4-dec", topicId: "decimals", name: "Add and subtract decimals" },
      { id: "g4-place", topicId: "place-value", name: "Place value through hundred thousands" },
      { id: "g4-word", topicId: "word-problems", name: "Word problems with larger numbers" },
      { id: "g4-measure", topicId: "measurement", name: "Perimeter and unit conversions" },
    ],
  },
  {
    id: "5",
    label: "Grade 5",
    sheetSize: 10,
    topics: [
      { id: "multiplication", label: "Multiplication", blurb: "Multi-digit multiplication" },
      { id: "division", label: "Division", blurb: "Division with remainders" },
      { id: "fractions", label: "Fractions", blurb: "Add, subtract, and multiply fractions" },
      { id: "decimals", label: "Decimals", blurb: "Decimal operations" },
      { id: "place-value", label: "Place value", blurb: "Decimal place value" },
      { id: "measurement", label: "Measurement", blurb: "Convert measurements" },
      { id: "word-problems", label: "Word problems", blurb: "Multi-step word problems" },
      { id: "order-of-operations", label: "Order of operations", blurb: "Parentheses and the order of operations" },
    ],
    skills: [
      { id: "g5-mult", topicId: "multiplication", name: "Multiply multi-digit numbers" },
      { id: "g5-div", topicId: "division", name: "Division with remainders" },
      { id: "g5-frac", topicId: "fractions", name: "Add and subtract fractions" },
      { id: "g5-frac-mul", topicId: "fractions", name: "Multiply fractions" },
      { id: "g5-dec", topicId: "decimals", name: "Multiply and divide decimals" },
      { id: "g5-place", topicId: "place-value", name: "Decimal place value" },
      { id: "g5-measure", topicId: "measurement", name: "Convert measurements" },
      { id: "g5-word", topicId: "word-problems", name: "Multi-step word problems" },
      { id: "g5-order", topicId: "order-of-operations", name: "Order of operations" },
    ],
  },
];

export function getGrade(gradeId) {
  return GRADES.find((grade) => grade.id === String(gradeId)) || null;
}

export function listSkills() {
  return GRADES.flatMap((grade) =>
    grade.skills.map((skill) => ({ ...skill, gradeId: grade.id })),
  );
}

export function skillById(skillId) {
  return listSkills().find((skill) => skill.id === skillId) || null;
}

export function skillsForTopics(gradeId, topicIds) {
  const grade = getGrade(gradeId);
  if (!grade) return [];
  const wanted = new Set(topicIds || []);
  return grade.skills
    .filter((skill) => wanted.has(skill.topicId))
    .map((skill) => ({ ...skill, gradeId: grade.id }));
}

export function allSkillIdsForGrade(gradeId) {
  const grade = getGrade(gradeId);
  return grade ? grade.skills.map((skill) => skill.id) : [];
}

export function publicCatalog() {
  return GRADES.map((grade) => ({
    id: grade.id,
    label: grade.label,
    sheetSize: grade.sheetSize,
    topics: grade.topics.map((topic) => ({ ...topic })),
    skills: grade.skills.map((skill) => ({ ...skill })),
  }));
}

export { GRADES };
