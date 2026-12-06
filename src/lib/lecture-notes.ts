export const noteContent = {
  economics: {
    title: "Introduction to Microeconomics",
    summary:
      "Microeconomics studies how individuals and businesses make choices with limited resources.",
    points: [
      "Scarcity: resources are limited, while human wants are unlimited.",
      "Opportunity cost: the value of the next-best alternative forgone.",
      "Elasticity: how demand responds to changes in price.",
    ],
    simple:
      "We can’t have everything at once. When we choose one thing, we give up something else. Economics helps us understand these everyday choices.",
    example:
      "If you spend an hour studying instead of working, the wages you could have earned are part of your opportunity cost.",
  },
  psychology: {
    title: "Cognitive Psychology: Memory & Learning",
    summary:
      "Cognitive psychology explores the mental processes involved in learning and remembering.",
    points: [
      "Working memory temporarily holds information needed for current tasks.",
      "Long-term memory retains knowledge across extended periods.",
      "Active recall and spaced repetition strengthen retention.",
    ],
    simple:
      "Your brain keeps some information for a short time and some for much longer. Reviewing a little at a time helps you remember.",
    example:
      "Try closing your notes and explaining a concept in your own words, then return to it next week.",
  },
  business: {
    title: "Principles of Management",
    summary: "Management coordinates people and resources toward shared organizational goals.",
    points: [
      "Organizational culture includes shared values and behaviors.",
      "Planning establishes clear goals and allocates resources.",
      "Leadership supports collaboration and effective decisions.",
    ],
    simple:
      "A good manager helps people work together. Clear goals and shared values help a team succeed.",
    example:
      "A team with weekly check-ins and clear responsibilities can coordinate a group project more effectively.",
  },
};

const koreanBusinessNotes = {
  title: "경영학 원론",
  summary: "경영은 조직의 공동 목표를 달성하기 위해 사람과 자원을 조정하는 활동입니다.",
  points: [
    "조직 문화는 구성원이 공유하는 가치와 행동을 포함합니다.",
    "계획은 명확한 목표를 설정하고 자원을 배분합니다.",
    "리더십은 협업과 효과적인 의사 결정을 지원합니다.",
  ],
  simple:
    "좋은 관리자는 사람들이 함께 일하도록 돕습니다. 명확한 목표와 공유된 가치는 팀의 성공에 도움이 됩니다.",
  example:
    "매주 진행 상황을 확인하고 역할을 명확히 나누는 팀은 공동 과제를 더 효과적으로 수행할 수 있습니다.",
};
export function getLectureNotes(id: string) {
  if (id === "business") return { ...koreanBusinessNotes, language: "Korean" as const };
  const note = id === "psychology" ? noteContent.psychology : noteContent.economics;
  return { ...note, language: "English" as const };
}
