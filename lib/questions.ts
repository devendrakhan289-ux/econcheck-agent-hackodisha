// Ported verbatim from the pre-existing Dubai EconCheck prototype
// (prototype/questions.js, built before HackOdisha). Only types/exports added.
export interface QuestionZh { question: string; options: string[]; explain: string; misconception: string; }
export interface Question {
  id: number; concept: string; conceptZh: string; question: string;
  options: string[]; answer: number; explain: string;
  misconception: string; misconceptionTitle: string;
  zh?: QuestionZh; variant?: boolean; variantSource?: string;
  generated?: boolean;
}
export interface Concept { en: string; zh: string; }

// EconCheck Agent — question bank, Chapter 1, Econometrics (《计量经济学》绪论)
// Source: the Chapter 1 one-page notes (Nanjing University of Finance and
// Economics MOOC, Econometrics). Questions 1–10 are the verified EconCheck
// bank, translated into English for the Dubai championship demo; the original
// Chinese is kept in each question's `zh` field so the grounding stays
// auditable. Nothing here invents course content.
// Q11 is the ONE template variant: it restates Q10's documented
// misconception (correlation ≠ causation) in a second form, for the demo's
// "harder variant on the same weak concept" beat. It is flagged variant:true
// and is not one of the original 10 questions.
// Concepts: Definition 定义 | Purpose 目的 | Model 模型 | Data 数据 |
// Variables 变量 | Process 流程 | Traps 易错
// Format: { id, concept, conceptZh, question, options[4], answer (0-based),
//   explain, misconception, misconceptionTitle, zh: {question, options,
//   explain, misconception}, variant? }
export const QUESTIONS: Question[] = [
  {
    id: 1,
    concept: "Definition",
    conceptZh: "定义",
    question: "Which three disciplines combine to form econometrics?",
    options: [
      "Economic theory, mathematics, statistics",
      "Economic theory, physics, statistics",
      "Mathematics, statistics, computer science",
      "Economic theory, mathematics, sociology"
    ],
    answer: 0,
    explain: "Econometrics = economic theory + mathematics + statistics: using quantitative methods to analyse economic phenomena, test theories and make predictions.",
    misconception: "Thinking econometrics is just statistics, or just mathematics — and leaving out economic theory.",
    misconceptionTitle: "Econometrics is just statistics",
    zh: {
      question: "计量经济学由哪三门学科结合而成？",
      options: ["经济理论、数学、统计学", "经济理论、物理学、统计学", "数学、统计学、计算机科学", "经济理论、数学、社会学"],
      explain: "定义：计量经济学 = 经济理论 + 数学 + 统计学，用定量方法分析经济现象、检验理论、做预测。",
      misconception: "以为计量经济学只是统计学或只是数学，漏掉了经济理论这一根。"
    }
  },
  {
    id: 2,
    concept: "Purpose",
    conceptZh: "目的",
    question: "Which of the following is NOT one of the four purposes of econometrics?",
    options: ["Structural analysis", "Economic forecasting", "Describing economic history", "Policy evaluation"],
    answer: 2,
    explain: "The four purposes are structural analysis, economic forecasting, policy evaluation, and testing and developing economic theory. “Describing economic history” is not one of them.",
    misconception: "Treating “describing the past” as “analysing structure” — structural analysis explains quantitative relationships between variables; it is not storytelling.",
    misconceptionTitle: "Describing the past = analysing structure",
    zh: {
      question: "下列哪一项不是计量经济学的四个目的之一？",
      options: ["结构分析", "经济预测", "描述经济历史", "政策评价"],
      explain: "四个目的：结构分析、经济预测、政策评价、检验与发展经济理论。“描述经济历史”不在其中。",
      misconception: "把“描述过去”等同于“分析结构”——结构分析是解释变量之间的数量关系，不是讲故事。"
    }
  },
  {
    id: 3,
    concept: "Model",
    conceptZh: "模型",
    question: "In the model Y = f(X) + μ, what does μ stand for?",
    options: ["Explained variable", "Explanatory variable", "Stochastic disturbance term", "Model parameter"],
    answer: 2,
    explain: "The three elements of a model are variables, parameters and the stochastic disturbance μ. μ is not an error you can simply delete — it is part of the model.",
    misconception: "Treating μ as a “calculation error” and assuming a better model should make μ equal zero.",
    misconceptionTitle: "μ is just a calculation error",
    zh: {
      question: "在模型 Y = f(X) + μ 中，μ 代表什么？",
      options: ["被解释变量", "解释变量", "随机扰动项", "模型参数"],
      explain: "模型三要素是变量、参数、随机扰动项 μ。μ 不是可以随手删掉的误差，而是模型的组成部分。",
      misconception: "把 μ 当成“算错了的残差”，以为模型越好 μ 就应该等于零。"
    }
  },
  {
    id: 4,
    concept: "Model",
    conceptZh: "模型",
    question: "Which of the following is a common reason the stochastic disturbance μ exists?",
    options: [
      "Omitted variables",
      "All factors are already in the model",
      "Measurement is completely error-free",
      "The model is specified perfectly"
    ],
    answer: 0,
    explain: "μ exists because of omitted variables, measurement error, random factors and specification error. The other three options are the exact opposite of these causes.",
    misconception: "Thinking that with enough data and a detailed enough model, μ would disappear — randomness itself means μ can never be fully eliminated.",
    misconceptionTitle: "Enough data makes μ disappear",
    zh: {
      question: "下列哪一项是随机扰动项 μ 存在的常见原因？",
      options: ["遗漏变量", "所有影响因素都已列入模型", "测量完全没有误差", "模型设定完全正确"],
      explain: "μ 存在的原因：遗漏变量、测量误差、随机因素、设定误差。后三个选项恰好是这些原因的反面。",
      misconception: "以为只要数据够多、模型够细，μ 就会消失——随机因素本身就决定了 μ 无法彻底消除。"
    }
  },
  {
    id: 5,
    concept: "Data",
    conceptZh: "数据",
    question: "Data collected on the same object over time belongs to which type?",
    options: ["Time-series data", "Cross-sectional data", "Panel data", "Experimental data"],
    answer: 0,
    explain: "Data splits three ways by time and object: time-series, cross-sectional, panel. This question asks about the first split; experimental vs observational is a different split — by source, not by dimension. Don’t mix the two.",
    misconception: "Mixing the two classifications — “experimental data” describes how data was obtained, not how it is arranged.",
    misconceptionTitle: "Mixing the two data classifications",
    zh: {
      question: "对同一个对象按时间先后收集的数据属于哪一类？",
      options: ["时间序列数据", "截面数据", "面板数据", "实验数据"],
      explain: "数据按时间/对象分三类：时间序列、截面、面板。本题问的是第一种分法；实验数据 vs 观测数据是按来源分的另一种分法，别混了。",
      misconception: "把两种分法混在一起——“实验数据”说的是数据怎么来的，不是按什么维度排的。"
    }
  },
  {
    id: 6,
    concept: "Data",
    conceptZh: "数据",
    question: "Data collected on different objects at the same point in time belongs to which type?",
    options: ["Time-series data", "Cross-sectional data", "Panel data", "Observational data"],
    answer: 1,
    explain: "Same point in time, different objects = cross-sectional data. Panel data is “multiple objects × multiple time points” combined.",
    misconception: "Seeing “multiple objects” and picking panel — panel also needs the time dimension.",
    misconceptionTitle: "“Multiple objects” means panel",
    zh: {
      question: "在同一时点上对不同对象收集的数据属于哪一类？",
      options: ["时间序列数据", "截面数据", "面板数据", "观测数据"],
      explain: "同一时点、不同对象 = 截面数据。面板数据则是“多个对象 × 多个时点”的组合。",
      misconception: "看到“多个对象”就选面板——面板还要再加一个时间维度才算。"
    }
  },
  {
    id: 7,
    concept: "Variables",
    conceptZh: "变量",
    question: "In the model Y = f(X) + μ, what kind of variable is Y?",
    options: ["Explained (dependent) variable", "Explanatory variable", "Dummy variable", "Exogenous variable"],
    answer: 0,
    explain: "Y is the explained variable; X is the explanatory variable. A dummy variable is a special explanatory variable taking 0/1; an exogenous variable is a determining factor outside the model.",
    misconception: "Swapping Y and X — the left of the equals sign is what is being explained; the right explains it.",
    misconceptionTitle: "Swapping Y and X",
    zh: {
      question: "在模型 Y = f(X) + μ 中，Y 是什么变量？",
      options: ["被解释变量", "解释变量", "虚拟变量", "外生变量"],
      explain: "Y 是被解释变量，X 是解释变量。虚拟变量是取 0/1 的特殊解释变量，外生变量则是模型之外的决定因素。",
      misconception: "把 Y 和 X 的位置记反——等号左边是被解释的，右边是用来解释的。"
    }
  },
  {
    id: 8,
    concept: "Variables",
    conceptZh: "变量",
    question: "An explanatory variable that is correlated with the stochastic disturbance μ belongs to which type?",
    options: ["Exogenous variable", "Endogenous variable", "Dummy variable", "Explained variable"],
    answer: 1,
    explain: "Endogenous variables are correlated with μ; exogenous variables are not. This is the most important dividing line when you later learn estimation methods.",
    misconception: "Thinking “endogenous” just means “a variable inside the model” — the point is not inside vs outside, but whether it is correlated with μ.",
    misconceptionTitle: "“Endogenous” just means “inside the model”",
    zh: {
      question: "与随机扰动项 μ 相关的解释变量属于哪一类？",
      options: ["外生变量", "内生变量", "虚拟变量", "被解释变量"],
      explain: "内生变量与 μ 相关，外生变量与 μ 无关。这是后面学估计方法时最关键的一条分界线。",
      misconception: "以为“内生”就是“模型内部的变量”——关键不在内外，而在是否与 μ 相关。"
    }
  },
  {
    id: 9,
    concept: "Process",
    conceptZh: "流程",
    question: "In the six-step research process, the “testing” step covers which four checks?",
    options: [
      "Economic, statistical, econometric, forecasting",
      "Structure, forecasting, evaluation, testing",
      "Time, cross-section, panel, experiment",
      "Omission, measurement, randomness, specification"
    ],
    answer: 0,
    explain: "Testing must pass four checks: economic significance, statistical, econometric and forecasting. The other options are other lists from this chapter — the four purposes, the three data types plus the source split, the four causes of μ. Don’t mix the lists up.",
    misconception: "Mixing up the chapter’s lists — purposes, data types, causes of μ and the four testing checks are each their own list.",
    misconceptionTitle: "Mixing up the chapter’s lists",
    zh: {
      question: "研究六步中的“检验”环节包括哪四关？",
      options: ["经济意义、统计、计量、预测", "结构、预测、评价、检验", "时间、截面、面板、实验", "遗漏、测量、随机、设定"],
      explain: "检验要过四关：经济意义、统计、计量、预测。其余三个选项分别是“四个目的”“三类数据+来源分法”“μ 的四个成因”，都是本章别的清单，别张冠李戴。",
      misconception: "把本章的几张清单互相串味——目的、数据、μ 成因、检验四关，各是各的。"
    }
  },
  {
    id: 10,
    concept: "Traps",
    conceptZh: "易错",
    question: "Which of the following statements is correct?",
    options: [
      "Econometrics is mathematical economics",
      "Correlation equals causation",
      "Mathematical economics only expresses economic theory; it does not estimate or test",
      "The stochastic disturbance μ can simply be ignored"
    ],
    answer: 2,
    explain: "The traps: econometrics ≠ mathematical economics (the latter only expresses theory — no estimation, no testing); correlation ≠ causation; μ is one of the three elements of a model and cannot be ignored.",
    misconception: "The two most common traps are both here: treating “correlation” as “causation”, and treating “mathematical economics” as “econometrics”.",
    misconceptionTitle: "Treating correlation as causation",
    zh: {
      question: "下列说法哪一项是正确的？",
      options: ["计量经济学就是数理经济学", "相关关系就等于因果关系", "数理经济学只表达经济理论，不做估计和检验", "随机扰动项 μ 可以直接忽略"],
      explain: "易错点：计量经济学 ≠ 数理经济学（后者只表达理论、不估计检验）；相关 ≠ 因果；μ 是模型三要素之一，不能忽略。",
      misconception: "最常见的两个坑都在这里：把“相关”等同于“因果”，把“数理经济”等同于“计量经济”。"
    }
  },
  {
    id: 11,
    concept: "Traps",
    conceptZh: "易错",
    variant: true,
    variantSource: "Template variant of Q10's documented misconception (correlation ≠ causation). Not one of the original 10 questions.",
    question: "A study finds that two variables move together. What can we conclude?",
    options: [
      "One must cause the other",
      "Correlation does not imply causation",
      "The correlation proves the model is correct",
      "The two variables are unrelated"
    ],
    answer: 1,
    explain: "Correlation ≠ causation. Two variables moving together shows an association, not a causal link — the same trap as Q10, tested the other way round.",
    misconception: "Treating “correlation” as “causation” — moving together is not proof that one causes the other.",
    misconceptionTitle: "Treating correlation as causation",
    zh: {
      question: "一项研究发现两个变量一起变动，能得出什么结论？",
      options: ["一个必然导致另一个", "相关不等于因果", "相关性证明模型正确", "两个变量没有关系"],
      explain: "相关 ≠ 因果。两个变量一起变动只能说明有关联，不能说明因果——和第 10 题同一个坑，换个方向再测一次。",
      misconception: "把“相关”等同于“因果”——一起变动不等于一个导致另一个。"
    }
  }
];

// Concept order shown in the mastery memory panel.
export const CONCEPTS: Concept[] = [
  { en: "Definition", zh: "定义" },
  { en: "Purpose", zh: "目的" },
  { en: "Model", zh: "模型" },
  { en: "Data", zh: "数据" },
  { en: "Variables", zh: "变量" },
  { en: "Process", zh: "流程" },
  { en: "Traps", zh: "易错" }
];
