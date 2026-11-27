"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { hintSteps, LearningVisual, whyText } from "./learning-visual";
import { hasWrittenMethod, WrittenMethod } from "./written-method";

type Mode = "today" | "grade4" | "grade5" | "story" | "diagnostic" | "written" | "longDivide" | "volume" | "numberSense" | "average";
type Screen = "home" | "quiz" | "result";
type Grade = 4 | 5;
type Difficulty = "基礎" | "標準" | "応用";

type PuzzleData = {
  kind: "multiply" | "divide";
  variant?: "large";
  layout: string;
  solvedLayout: string;
  hintSteps: string[];
  solutionSteps: string[];
};

type VolumeData = {
  kind: "rectangular" | "cube" | "missingHeight";
  length: number;
  width: number;
  height: number;
  unit: "cm" | "m";
  volume: number;
};

type NumberSenseData = {
  kind: "scale" | "compose" | "place";
  source?: number;
  direction?: "times" | "divide";
  steps?: number;
  parts?: Array<{ place: number; count: number }>;
  targetPlace?: number;
};

type FractionCommonData = {
  operator: "+" | "−";
  leftNumerator: number;
  leftDenominator: number;
  rightNumerator: number;
  rightDenominator: number;
  commonDenominator: number;
  leftConvertedNumerator: number;
  rightConvertedNumerator: number;
};

type AverageData = {
  kind: "equalize" | "missing";
  values: number[];
  count: number;
  total: number;
  average: number;
  unit?: string;
  missingValue?: number;
};

type Question = {
  id: string;
  grade: Grade;
  unit: string;
  difficulty: Difficulty;
  story: boolean;
  prompt: string;
  answer: number;
  answerText: string;
  unitLabel?: string;
  explanation: string;
  hint: string;
  tolerance?: number;
  requireExactFraction?: boolean;
  remainder?: number;
  puzzle?: PuzzleData;
  volume?: VolumeData;
  numberSense?: NumberSenseData;
  fractionCommon?: FractionCommonData;
  averageData?: AverageData;
};

type AnswerRecord = {
  question: Question;
  input: string;
  correct: boolean;
};

type UnitStats = Record<string, { correct: number; total: number }>;

type DailyStats = {
  questions: number;
  correct: number;
  seconds: number;
  correctUnknown?: boolean;
  timeUnknown?: boolean;
  dailyGoalCompleted?: boolean;
};

type SavedProgress = {
  total: number;
  correct: number;
  unscored: number;
  streak: number;
  lastStudyDate: string;
  weekly: Record<string, number>;
  units: UnitStats;
  daily: Record<string, DailyStats>;
};

const EMPTY_PROGRESS: SavedProgress = {
  total: 0,
  correct: 0,
  unscored: 0,
  streak: 0,
  lastStudyDate: "",
  weekly: {},
  units: {},
  daily: {},
};

function normalizeProgress(value: unknown): SavedProgress {
  const parsed = value && typeof value === "object" ? value as Partial<SavedProgress> : {};
  return {
    ...EMPTY_PROGRESS,
    ...parsed,
    weekly: { ...(parsed.weekly ?? {}) },
    units: { ...(parsed.units ?? {}) },
    daily: { ...(parsed.daily ?? {}) },
  };
}

function mergeProgress(remoteValue: unknown, localValue: unknown): SavedProgress {
  const remote = normalizeProgress(remoteValue);
  const local = normalizeProgress(localValue);
  const weekly: Record<string, number> = { ...remote.weekly };
  const units: UnitStats = { ...remote.units };
  const daily: Record<string, DailyStats> = { ...remote.daily };

  Object.entries(local.weekly).forEach(([key, value]) => {
    weekly[key] = Math.max(weekly[key] ?? 0, value);
  });
  Object.entries(local.units).forEach(([key, value]) => {
    const saved = units[key] ?? { correct: 0, total: 0 };
    units[key] = {
      correct: Math.max(saved.correct, value.correct),
      total: Math.max(saved.total, value.total),
    };
  });
  Object.entries(local.daily).forEach(([key, value]) => {
    const saved = daily[key] ?? { questions: 0, correct: 0, seconds: 0 };
    daily[key] = {
      questions: Math.max(saved.questions, value.questions),
      correct: Math.max(saved.correct, value.correct),
      seconds: Math.max(saved.seconds, value.seconds),
      correctUnknown: Boolean(saved.correctUnknown || value.correctUnknown),
      timeUnknown: Boolean(saved.timeUnknown || value.timeUnknown),
      dailyGoalCompleted: Boolean(saved.dailyGoalCompleted || value.dailyGoalCompleted),
    };
  });

  return {
    total: Math.max(remote.total, local.total),
    correct: Math.max(remote.correct, local.correct),
    unscored: Math.max(remote.unscored, local.unscored),
    streak: Math.max(remote.streak, local.streak),
    lastStudyDate: remote.lastStudyDate > local.lastStudyDate ? remote.lastStudyDate : local.lastStudyDate,
    weekly,
    units,
    daily,
  };
}

function reconcileUncountedToday(progress: SavedProgress): SavedProgress {
  const key = todayKey();
  const currentDay = progress.daily[key];
  const countedToday = progress.weekly[key] ?? 0;

  if (!currentDay || currentDay.questions <= 0 || countedToday !== 0) return progress;

  const yesterday = dateOffset(-1);
  return {
    ...progress,
    total: progress.total + currentDay.questions,
    correct: progress.correct + currentDay.correct,
    unscored: progress.unscored + (currentDay.correctUnknown ? currentDay.questions : 0),
    streak: progress.lastStudyDate === key
      ? progress.streak
      : progress.lastStudyDate === yesterday
        ? progress.streak + 1
        : 1,
    lastStudyDate: key,
    weekly: { ...progress.weekly, [key]: currentDay.questions },
  };
}

const MODE_LABELS: Record<Mode, string> = {
  today: "きょうの10問",
  grade4: "4年生の復習",
  grade5: "5年生の学習",
  story: "文章問題",
  diagnostic: "基礎チェック",
  written: "筆算の練習",
  longDivide: "3桁÷2桁の筆算特訓",
  volume: "体積を図で練習",
  numberSense: "整数と小数のしくみ",
  average: "平均を順番に練習",
};

const UNITS_4 = [
  "大きな数",
  "たし算・ひき算",
  "かけ算",
  "わり算",
  "小数",
  "分数",
  "角度",
  "面積",
];

const UNITS_5 = [
  "整数と小数",
  "整数の性質",
  "小数のかけ算",
  "小数のわり算",
  "分数の計算",
  "平均",
  "割合",
  "図形の面積",
  "体積",
];

const rand = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;
const pick = <T,>(items: T[]) => items[rand(0, items.length - 1)];
const round = (n: number, digits = 2) => Number(n.toFixed(digits));
const gcd = (a: number, b: number): number =>
  b === 0 ? Math.abs(a) : gcd(b, a % b);
const lcm = (a: number, b: number) => Math.abs(a * b) / gcd(a, b);

function todayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dateOffset(days: number) {
  const [year, month, day] = todayKey().split("-").map(Number);
  return todayKey(new Date(Date.UTC(year, month - 1, day + days, 12)));
}

function formatDayLabel(key: string) {
  const [, month, day] = key.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function formatStudyTime(seconds: number) {
  if (seconds < 60) return seconds > 0 ? "1分未満" : "0分";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes}分`;
  return rest ? `${hours}時間${rest}分` : `${hours}時間`;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function questionBase(
  grade: Grade,
  unit: string,
  difficulty: Difficulty,
  prompt: string,
  answer: number,
  explanation: string,
  hint: string,
  extras: Partial<Question> = {},
): Question {
  return {
    id: makeId(),
    grade,
    unit,
    difficulty,
    story: false,
    prompt,
    answer,
    answerText: String(answer),
    explanation,
    hint,
    ...extras,
  };
}

function maskTextDigit(text: string) {
  const indexes = [...text].map((character, index) => /\d/.test(character) ? index : -1).filter((index) => index >= 0);
  const index = pick(indexes);
  return { masked: `${text.slice(0, index)}□${text.slice(index + 1)}`, digit: Number(text[index]) };
}

function maskDigit(value: number) {
  return maskTextDigit(String(value));
}

function trimDecimal(value: number, digits = 2) {
  return value.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

function multiplicationPuzzleLayout(a: number | string, b: number | string, partials: string[], product: string) {
  const width = Math.max(String(a).length, String(b).length + 2, ...partials.map((value) => value.length), product.length) + 2;
  const line = "─".repeat(width);
  const rows = [String(a).padStart(width), `× ${b}`.padStart(width), line];
  if (partials.length > 1) {
    partials.forEach((value) => rows.push(value.padStart(width)));
    rows.push(line);
  }
  rows.push(product.padStart(width));
  return rows.join("\n");
}

function divisionPuzzleProcedure(dividend: number, divisor: number) {
  const digits = String(dividend).split("").map(Number);
  const steps: string[] = [];
  let current = 0;
  let started = false;
  digits.forEach((digit, index) => {
    current = current * 10 + digit;
    if (!started && current < divisor && index < digits.length - 1) return;
    started = true;
    const q = Math.floor(current / divisor);
    const product = q * divisor;
    const remainder = current - product;
    const next = digits[index + 1];
    steps.push(`${current} の中に ${divisor} は ${q} 回。商に ${q} を立て、${divisor} × ${q} = ${product} を下に書きます。${current} − ${product} = ${remainder}${next === undefined ? " で終わりです。" : `、次の ${next} をおろします。`}`);
    current = remainder;
  });
  return steps;
}

function divisionPuzzleProcedureText(dividendText: string, divisor: number) {
  const characters = [...dividendText];
  const steps: string[] = [];
  let current = 0;
  let started = false;
  let decimalPending = false;

  characters.forEach((character, index) => {
    if (character === ".") {
      decimalPending = true;
      return;
    }
    const digit = Number(character);
    current = current * 10 + digit;
    const hasNextDigit = characters.slice(index + 1).some((value) => /\d/.test(value));
    if (!started && current < divisor && hasNextDigit) return;
    started = true;
    const quotientDigit = Math.floor(current / divisor);
    const product = quotientDigit * divisor;
    const remainder = current - product;
    const nextDigit = characters.slice(index + 1).find((value) => /\d/.test(value));
    const decimalNote = decimalPending ? "わられる数の小数点まで来たので、商にも真上へ小数点を打ちます。" : "";
    steps.push(`${decimalNote}${current} の中に ${divisor} は ${quotientDigit} 回。商に ${quotientDigit} を立て、${divisor} × ${quotientDigit} = ${product} を下に書きます。${current} − ${product} = ${remainder}${nextDigit === undefined ? " で終わりです。" : `、次の ${nextDigit} をおろします。`}`);
    decimalPending = false;
    current = remainder;
  });
  return steps;
}

function makeMissingQuestion(kind: "multiply" | "divide", difficulty: Difficulty): Question {
  if (kind === "multiply") {
    const a = rand(difficulty === "基礎" ? 12 : 21, difficulty === "応用" ? 98 : 69);
    let b = difficulty === "基礎" ? rand(2, 9) : rand(11, difficulty === "応用" ? 39 : 19);
    while (b % 10 === 0) b = rand(11, difficulty === "応用" ? 39 : 19);
    const ones = b % 10;
    const tens = Math.floor(b / 10);
    const partialValues = tens ? [a * ones, a * tens * 10] : [a * ones];
    const product = a * b;
    const firstMultiply = (a % 10) * ones;
    const firstCarry = Math.floor(firstMultiply / 10);
    const nextMultiply = Math.floor(a / 10) * ones + firstCarry;
    const targetRow = tens ? rand(0, 2) : 1;
    const targets = [...partialValues, product];
    const target = maskDigit(targets[targetRow]);
    const maskedPartials = partialValues.map((value, index) => index === targetRow ? target.masked : String(value));
    const maskedProduct = targetRow === partialValues.length ? target.masked : String(product);
    const fullPartials = partialValues.map(String);
    const puzzle: PuzzleData = {
      kind,
      layout: multiplicationPuzzleLayout(a, b, maskedPartials, maskedProduct),
      solvedLayout: multiplicationPuzzleLayout(a, b, fullPartials, String(product)),
      hintSteps: [
        `1段目は右下の一の位 ${ones} から。まず ${a % 10} × ${ones} = ${firstMultiply}。${firstMultiply % 10} を一の位に書き、${firstCarry ? `${firstCarry} を左へ小さくくり上げます。` : "くり上がりはありません。"}`,
        `${Math.floor(a / 10)} × ${ones}${firstCarry ? ` + くり上がり ${firstCarry}` : ""} = ${nextMultiply}。右から左へ進むと、1段目ができます。`,
        ...(tens ? [`2段目は下の十の位 ${tens}。${a} × ${tens} を計算し、十の位の計算なので答えを1けた左へずらします。`, `最後は ${partialValues[0]} と ${partialValues[1]} の右端をそろえ、一の位の列から左へ、たてにたします。`] : ["かける数が1けただから、段をたす計算はありません。できた1段がそのまま答えです。"]),
        "□のある列まで、右から順番に計算しましょう。",
      ],
      solutionSteps: [
        `1段目：${a} × ${ones} = ${partialValues[0]}。一の位の列から書きます。`,
        ...(tens ? [`2段目：${a} × ${tens} = ${a * tens}。十の位をかけたので、1けた左へずらすと ${partialValues[1]} です。`] : []),
        `${partialValues.join(" + ")} = ${product}。したがって、□に入る数字は ${target.digit} です。`,
      ],
    };
    return questionBase(4, "虫食い筆算・かけ算", difficulty, "筆算の □ に入る数字を1つ答えましょう。", target.digit, `正しい筆算にすると ${a} × ${b} = ${product}。□は ${target.digit} です。`, "右下の一の位から順番に計算しよう。", { puzzle });
  }

  const divisor = rand(difficulty === "基礎" ? 2 : 6, difficulty === "応用" ? 19 : 9);
  const quotient = rand(difficulty === "基礎" ? 12 : 21, difficulty === "応用" ? 89 : 59);
  const dividend = divisor * quotient;
  const target = maskDigit(quotient);
  const width = String(dividend).length + 5;
  const makeLayout = (shownQuotient: string) => `${shownQuotient.padStart(width)}\n${`${divisor} ) ${dividend}`.padStart(width)}`;
  const procedure = divisionPuzzleProcedure(dividend, divisor);
  const firstDigits = String(dividend).slice(0, String(divisor).length);
  const puzzle: PuzzleData = {
    kind,
    layout: makeLayout(target.masked),
    solvedLayout: makeLayout(String(quotient)),
    hintSteps: [
      `わられる数 ${dividend} の左端から見ます。${Number(firstDigits) < divisor ? `最初の ${firstDigits} だけでは ${divisor} でわれないので、次の数字もいっしょに見ます。` : `${firstDigits} の中に ${divisor} が何回入るか考えます。`}`,
      `商を上に立てたら、「${divisor}をかける → 下に書く → ひく → 次の数字をおろす」の順です。`,
      "□は商の1けたです。□までの段を、左から順にやり直してみましょう。",
    ],
    solutionSteps: [...procedure, `商は ${quotient}。したがって、□に入る数字は ${target.digit} です。`],
  };
  return questionBase(4, "虫食い筆算・わり算", difficulty, "わり算の筆算の □ に入る数字を1つ答えましょう。", target.digit, `${dividend} ÷ ${divisor} = ${quotient}。□は ${target.digit} です。`, "左端から、たてる・かける・ひく・おろすをくり返そう。", { puzzle });
}

function makeLargeMissingQuestion(kind: "multiply" | "divide", difficulty: Difficulty): Question {
  if (kind === "multiply") {
    const a = rand(difficulty === "基礎" ? 101 : difficulty === "標準" ? 301 : 501, difficulty === "基礎" ? 299 : difficulty === "標準" ? 699 : 999);
    let b = rand(difficulty === "基礎" ? 11 : difficulty === "標準" ? 21 : 41, difficulty === "基礎" ? 19 : difficulty === "標準" ? 49 : 99);
    while (b % 10 === 0) b = rand(11, difficulty === "応用" ? 99 : 49);
    const ones = b % 10;
    const tens = Math.floor(b / 10);
    const partialValues = [a * ones, a * tens * 10];
    const product = a * b;
    const targetRow = rand(0, 2);
    const targets = [...partialValues, product];
    const target = maskDigit(targets[targetRow]);
    const maskedPartials = partialValues.map((value, index) => index === targetRow ? target.masked : String(value));
    const maskedProduct = targetRow === partialValues.length ? target.masked : String(product);
    const puzzle: PuzzleData = {
      kind,
      variant: "large",
      layout: multiplicationPuzzleLayout(a, b, maskedPartials, maskedProduct),
      solvedLayout: multiplicationPuzzleLayout(a, b, partialValues.map(String), String(product)),
      hintSteps: [
        `3桁×2桁の筆算です。右下の一の位 ${ones} から始め、上の ${a} を右から左へ1けたずつかけます。くり上がりは、次の位のかけ算にたします。`,
        `1段目は ${a} × ${ones} = ${partialValues[0]}。一の位どうしが縦にそろうように書きます。`,
        `2段目は下の十の位 ${tens}。${a} × ${tens} = ${a * tens} ですが、${tens} は本当は ${tens * 10} なので、1けた左へずらして ${partialValues[1]} と書きます。`,
        `最後に ${partialValues[0]} と ${partialValues[1]} を位ごとにそろえ、一の位の列から左へたすと ${product}。□の列も同じ順番で確かめます。`,
      ],
      solutionSteps: [
        `一の位の段：${a} × ${ones} = ${partialValues[0]}。右端から書きます。`,
        `十の位の段：${a} × ${tens} = ${a * tens}。1けた左へずらして ${partialValues[1]} と書きます。`,
        `位をそろえて ${partialValues[0]} + ${partialValues[1]} = ${product}。したがって、□に入る数字は ${target.digit} です。`,
      ],
    };
    return questionBase(4, "虫食い筆算・3桁×2桁", difficulty, "3桁×2桁の筆算の □ に入る数字を1つ答えましょう。", target.digit, `${a} × ${b} = ${product}。□は ${target.digit} です。`, "右下からかけ、2段目は1けた左へずらして、最後にたそう。", { puzzle });
  }

  let divisor = 0;
  let quotient = 0;
  let dividend = 0;
  do {
    divisor = rand(difficulty === "基礎" ? 12 : difficulty === "標準" ? 21 : 41, difficulty === "基礎" ? 39 : difficulty === "標準" ? 59 : 89);
    quotient = rand(difficulty === "基礎" ? 3 : 12, difficulty === "基礎" ? 9 : difficulty === "標準" ? 29 : 39);
    dividend = divisor * quotient;
  } while (dividend < 100 || dividend > 999);
  const target = maskDigit(quotient);
  const width = String(dividend).length + 5;
  const makeLayout = (shownQuotient: string) => `${shownQuotient.padStart(width)}\n${`${divisor} ) ${dividend}`.padStart(width)}`;
  const procedure = divisionPuzzleProcedure(dividend, divisor);
  const firstDigit = Number(String(dividend)[0]);
  const firstTwoDigits = Number(String(dividend).slice(0, 2));
  const initialNumber = firstTwoDigits >= divisor ? firstTwoDigits : dividend;
  const quotientPlace = initialNumber === dividend ? "一の位" : "十の位";
  const puzzle: PuzzleData = {
    kind,
    variant: "large",
    layout: makeLayout(target.masked),
    solvedLayout: makeLayout(String(quotient)),
    hintSteps: [
      `3桁÷2桁の筆算です。左端の ${firstDigit} は ${divisor} より小さいので、${firstTwoDigits >= divisor ? `最初の2けた ${firstTwoDigits}` : `最初の2けた ${firstTwoDigits} でもまだ小さいため、3けた全部の ${dividend}`} から見ます。`,
      `${initialNumber} の中に ${divisor} が何回入るか考え、商を${quotientPlace}の上に立てます。大きすぎたら1つ下げます。`,
      initialNumber === dividend
        ? `商を立てたら「${divisor}をかける → 下に書く → ひく」。今回は3けた全部から始めたので、おろす数字はありません。`
        : `商を立てたら「${divisor}をかける → 下に書く → ひく → 次の数字をおろす」。おろした数でも同じ4つをくり返します。`,
      `□は商の1けたです。左から順にやり直し、最後はあまりが ${divisor} より小さいことも確かめましょう。`,
    ],
    solutionSteps: [...procedure, `商は ${quotient}。したがって、□に入る数字は ${target.digit} です。`],
  };
  return questionBase(4, "虫食い筆算・3桁÷2桁", difficulty, "3桁÷2桁の筆算の □ に入る数字を1つ答えましょう。", target.digit, `${dividend} ÷ ${divisor} = ${quotient}。□は ${target.digit} です。`, "左から見て、たてる・かける・ひく・おろすをくり返そう。", { puzzle });
}

function makeMissingGrade5Question(kind: "multiply" | "divide", difficulty: Difficulty): Question {
  if (kind === "multiply") {
    let aInt = rand(difficulty === "基礎" ? 12 : 101, difficulty === "応用" ? 999 : 399);
    let bInt = rand(difficulty === "基礎" ? 2 : 11, difficulty === "応用" ? 99 : 49);
    while (aInt % 10 === 0) aInt = rand(difficulty === "基礎" ? 12 : 101, difficulty === "応用" ? 999 : 399);
    while (bInt % 10 === 0) bInt = rand(difficulty === "基礎" ? 2 : 11, difficulty === "応用" ? 99 : 49);
    const aText = (aInt / 10).toFixed(1);
    const bText = (bInt / 10).toFixed(1);
    const multiplierDigits = String(bInt).split("").reverse().map(Number);
    const partialValues = multiplierDigits.map((digit, row) => aInt * digit * (10 ** row));
    const integerProduct = aInt * bInt;
    const productText = (integerProduct / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    const targetRow = partialValues.length === 1 ? partialValues.length : rand(0, partialValues.length);
    const target = targetRow === partialValues.length
      ? maskDigit(integerProduct)
      : maskDigit(partialValues[targetRow]);
    const maskedPartials = partialValues.map((value, index) => index === targetRow ? target.masked : String(value));
    const maskedProduct = targetRow === partialValues.length ? target.masked : String(integerProduct);
    const puzzle: PuzzleData = {
      kind,
      layout: multiplicationPuzzleLayout(aInt, bInt, maskedPartials, maskedProduct),
      solvedLayout: multiplicationPuzzleLayout(aInt, bInt, partialValues.map(String), String(integerProduct)),
      hintSteps: [
        `5年生の小数の筆算です。まず ${aText} と ${bText} の小数点をいったん外し、${aInt} × ${bInt} として計算します。`,
        `右下の一の位 ${multiplierDigits[0]} から始め、上の数を右から左へかけます。次の段は1けた左へずらします。`,
        `部分積を右端ではなく位でそろえてたしたら、もとの2つの数の小数部分は合わせて2けたなので、積の右から2けた目に小数点を戻します。`,
        "□のある列まで、かけ算・くり上がり・小数点の位置を一つずつ確認しましょう。",
      ],
      solutionSteps: [
        `小数点を外すと ${aInt} × ${bInt}。右下から順にかけます。`,
        ...partialValues.map((value, index) => `${index + 1}段目は ${value}${index ? `。下の数の${index === 1 ? "十" : index + 1}の位なので、${index}けた左へずらします。` : "。一の位の真下から書きます。"}`),
        `部分積をたすと ${integerProduct}。小数部分が合わせて2けたなので、答えは ${productText}。□は ${target.digit} です。`,
      ],
    };
    return questionBase(5, "虫食い筆算・小数のかけ算", difficulty, "小数のかけ算の筆算で、□に入る数字を1つ答えましょう。", target.digit, `${aText} × ${bText} = ${productText}。□は ${target.digit} です。`, "小数点を外して整数の筆算をし、最後に小数点を戻そう。", { puzzle });
  }

  const divisorDigit = rand(2, 9);
  const useDecimalQuotient = difficulty !== "基礎" || Math.random() > 0.5;
  let quotientTenths = rand(difficulty === "基礎" ? 12 : 21, difficulty === "応用" ? 99 : 69);
  while (useDecimalQuotient && quotientTenths % 10 === 0) quotientTenths = rand(12, difficulty === "応用" ? 99 : 69);
  const quotient = useDecimalQuotient ? quotientTenths / 10 : Math.max(2, Math.floor(quotientTenths / 10));
  const divisorText = (divisorDigit / 10).toFixed(1);
  const dividendText = trimDecimal((divisorDigit / 10) * quotient, 2);
  const normalizedDividendText = trimDecimal(Number(dividendText) * 10, 1);
  const quotientText = trimDecimal(quotient, 1);
  const target = maskTextDigit(quotientText);
  const makeLayout = (shownQuotient: string) => {
    const prefix = `${divisorDigit} ) `;
    const quotientRow = `${" ".repeat(prefix.length)}${shownQuotient.padStart(normalizedDividendText.length)}`;
    return [
      `${dividendText} ÷ ${divisorText}`,
      "↓ 両方の小数点を右へ1けた",
      quotientRow,
      `${prefix}${normalizedDividendText}`,
    ].join("\n");
  };
  const procedure = divisionPuzzleProcedureText(normalizedDividendText, divisorDigit);
  const puzzle: PuzzleData = {
    kind,
    layout: makeLayout(target.masked),
    solvedLayout: makeLayout(quotientText),
    hintSteps: [
      `5年生の小数の筆算です。わる数 ${divisorText} を整数にするため、小数点を右へ1けた動かして ${divisorDigit} にします。`,
      `わられる数 ${dividendText} の小数点も同じく右へ1けた動かし、${normalizedDividendText} ÷ ${divisorDigit} に直します。`,
      `商の小数点は、移したあとの ${normalizedDividendText} の小数点の真上です。「たてる → かける → ひく → おろす」をくり返します。`,
    ],
    solutionSteps: [
      `${dividendText} ÷ ${divisorText} は、両方の小数点を右へ1けた動かして ${normalizedDividendText} ÷ ${divisorDigit} にします。`,
      ...procedure,
      `商は ${quotientText}。したがって、□に入る数字は ${target.digit} です。`,
    ],
  };
  return questionBase(5, "虫食い筆算・小数のわり算", difficulty, "小数のわり算の筆算で、□に入る数字を1つ答えましょう。", target.digit, `${dividendText} ÷ ${divisorText} = ${quotientText}。□は ${target.digit} です。`, "わる数を整数にするため、両方の小数点を同じだけ動かそう。", { puzzle });
}

function PuzzleVisual({ puzzle, reveal = false }: { puzzle: PuzzleData; reveal?: boolean }) {
  return (
    <div className={`missing-puzzle ${puzzle.kind}`}>
      <span>{puzzle.kind === "multiply" ? "かけ算の筆算" : "わり算の筆算"}</span>
      <pre>{reveal ? puzzle.solvedLayout : puzzle.layout}</pre>
      <small>{reveal ? "□を入れた正しい形" : "□には 0〜9 の数字が1つ入ります"}</small>
    </div>
  );
}

function makeLongDivisionQuestion(difficulty: Difficulty, wantRemainder = Math.random() > 0.5): Question {
  let divisor = 0;
  let quotient = 0;
  let remainder = 0;
  let dividend = 0;

  do {
    divisor = rand(difficulty === "基礎" ? 12 : 18, difficulty === "応用" ? 49 : 39);
    quotient = rand(difficulty === "基礎" ? 3 : 12, difficulty === "応用" ? 39 : difficulty === "標準" ? 29 : 9);
    const product = divisor * quotient;
    const maxRemainder = Math.min(divisor - 1, 999 - product);
    remainder = wantRemainder && maxRemainder >= 1 ? rand(1, maxRemainder) : 0;
    dividend = product + remainder;
  } while (dividend < 100 || dividend > 999 || (wantRemainder && remainder === 0));

  const answerText = remainder ? `${quotient}あまり${remainder}` : String(quotient);
  const procedure = divisionPuzzleProcedure(dividend, divisor).join(" ");
  return questionBase(
    4,
    "3桁÷2桁の筆算",
    difficulty,
    `${dividend} ÷ ${divisor} = ?${remainder ? "（あまりも答えましょう）" : ""}`,
    quotient,
    `${procedure} 答えは ${answerText} です。`,
    `左から見て、${divisor} が1こ以上入るところまで数字をいっしょに見ます。商を立てたら「かける→ひく→おろす」です。`,
    { answerText, remainder: remainder || undefined },
  );
}

function makeGrade4(unit = pick(UNITS_4), difficulty?: Difficulty): Question {
  const level = difficulty ?? pick(["基礎", "標準", "応用"] as Difficulty[]);

  if (unit === "大きな数") {
    const tenThousands = rand(12, 980);
    const rest = rand(1, 9999);
    const n = tenThousands * 10000 + rest;
    if (level === "基礎") {
      return questionBase(4, unit, level, `${n.toLocaleString()} の千の位の数字はいくつですか。`, Math.floor(n / 1000) % 10, `千の位は、右から4番目の数字です。答えは ${Math.floor(n / 1000) % 10}。`, "右から一、十、百、千と数えよう。");
    }
    const add = rand(2, 9) * 10000;
    return questionBase(4, unit, level, `${n.toLocaleString()} に ${add.toLocaleString()} をたすといくつですか。`, n + add, `${n.toLocaleString()} + ${add.toLocaleString()} = ${(n + add).toLocaleString()} です。`, "同じ位どうしをそろえよう。");
  }

  if (unit === "たし算・ひき算") {
    const a = rand(level === "基礎" ? 100 : 1000, level === "応用" ? 99999 : 9999);
    const b = rand(10, Math.min(a - 1, level === "応用" ? 50000 : 5000));
    const plus = Math.random() > 0.45;
    const ans = plus ? a + b : a - b;
    return questionBase(4, unit, level, `${a.toLocaleString()} ${plus ? "+" : "−"} ${b.toLocaleString()} = ?`, ans, `位をそろえて計算すると ${ans.toLocaleString()} です。`, plus ? "一の位から順にたそう。" : "一の位から順にひこう。くり下がりに注意。" );
  }

  if (unit === "かけ算") {
    const a = rand(level === "基礎" ? 12 : 101, level === "応用" ? 999 : 499);
    const b = rand(level === "基礎" ? 2 : 11, level === "応用" ? 99 : 49);
    return questionBase(4, unit, level, `${a} × ${b} = ?`, a * b, `${a} × ${b} = ${(a * b).toLocaleString()} です。筆算では位をそろえ、最後に部分積をたします。`, "一の位をかけた答えと、十の位をかけた答えを分けて考えよう。" );
  }

  if (unit === "わり算") {
    const divisor = rand(level === "基礎" ? 2 : 11, level === "応用" ? 39 : 19);
    const quotient = rand(level === "基礎" ? 2 : 12, level === "応用" ? 99 : 49);
    const dividend = divisor * quotient;
    return questionBase(4, unit, level, `${dividend} ÷ ${divisor} = ?`, quotient, `${dividend} の中に ${divisor} が ${quotient} こ分あります。${dividend} ÷ ${divisor} = ${quotient}。`, "わる数の段を使って、わられる数に近い積を探そう。" );
  }

  if (unit === "小数") {
    const a = rand(12, 987) / 10;
    const b = rand(1, Math.floor(a * 10)) / 10;
    const plus = Math.random() > 0.4;
    const ans = round(plus ? a + b : a - b, 1);
    return questionBase(4, unit, level, `${a.toFixed(1)} ${plus ? "+" : "−"} ${b.toFixed(1)} = ?`, ans, `小数点を縦にそろえると、答えは ${ans} です。`, "小数点の位置をそろえて筆算しよう。" );
  }

  if (unit === "分数") {
    const den = pick([4, 5, 6, 8, 10]);
    const a = rand(1, den - 2);
    const b = rand(1, den - a);
    const num = a + b;
    const d = gcd(num, den);
    const text = d === den ? "1" : d > 1 ? `${num / d}/${den / d}` : `${num}/${den}`;
    return questionBase(4, unit, level, `${a}/${den} + ${b}/${den} = ?（約分できるときは約分します）`, num / den, `分母はそのままで、分子をたします。${a} + ${b} = ${num}。答えは ${text} です。`, "分母が同じ分数は、分子だけをたそう。", { answerText: text, tolerance: 0.0001 });
  }

  if (unit === "角度") {
    const known = rand(2, 16) * 10;
    const straight = Math.random() > 0.35;
    const total = straight ? 180 : 360;
    return questionBase(4, unit, level, `${total}°を、${known}°ともう一つの角に分けます。もう一つの角は何度ですか。`, total - known, `${total} − ${known} = ${total - known} なので、${total - known}°です。`, `全部の角度 ${total}° から、わかっている角度をひこう。`, { unitLabel: "度" });
  }

  const width = rand(3, level === "応用" ? 25 : 15);
  const height = rand(3, level === "応用" ? 25 : 15);
  return questionBase(4, "面積", level, `たて ${height}cm、横 ${width}cm の長方形の面積は何cm²ですか。`, width * height, `長方形の面積は「たて × 横」。${height} × ${width} = ${height * width}cm²です。`, "長方形の面積＝たて×横", { unitLabel: "cm²" });
}

function makeIntegerDecimalQuestion(difficulty: Difficulty): Question {
  if (difficulty === "基礎") {
    const source = rand(11, 989) / 10;
    const direction = Math.random() > 0.45 ? "times" : "divide";
    const answer = round(direction === "times" ? source * 10 : source / 10, 3);
    return questionBase(
      5,
      "整数と小数",
      difficulty,
      `${source} を10${direction === "times" ? "倍" : "分の1"}にした数はいくつですか。`,
      answer,
      direction === "times"
        ? `10倍すると、すべての数字の位が1つ大きくなります。小数点を右へ1けた動かして、${source} → ${answer} です。`
        : `10分の1にすると、すべての数字の位が1つ小さくなります。小数点を左へ1けた動かして、${source} → ${answer} です。`,
      direction === "times" ? "10倍は、小数点を右へ1けた動かそう。" : "10分の1は、小数点を左へ1けた動かそう。",
      { numberSense: { kind: "scale", source, direction, steps: 1 } },
    );
  }

  if (difficulty === "標準" && Math.random() > 0.45) {
    const thousands = rand(1, 8);
    const hundreds = rand(0, 9);
    const tens = rand(0, 9);
    const ones = rand(0, 9);
    const tenths = rand(0, 9);
    const hundredths = rand(1, 9);
    const answer = round(thousands * 1000 + hundreds * 100 + tens * 10 + ones + tenths / 10 + hundredths / 100, 2);
    const parts = [
      { place: 1000, count: thousands },
      { place: 100, count: hundreds },
      { place: 10, count: tens },
      { place: 1, count: ones },
      { place: 0.1, count: tenths },
      { place: 0.01, count: hundredths },
    ];
    return questionBase(
      5,
      "整数と小数",
      difficulty,
      `1000を${thousands}こ、100を${hundreds}こ、10を${tens}こ、1を${ones}こ、0.1を${tenths}こ、0.01を${hundredths}こ合わせた数はいくつですか。`,
      answer,
      `それぞれの位に数字を入れます。千の位から順に ${thousands}、${hundreds}、${tens}、${ones}、小数第一位に ${tenths}、小数第二位に ${hundredths} を置くので、${answer} です。`,
      "千・百・十・一・0.1・0.01の順に、位の表へ入れよう。",
      { numberSense: { kind: "compose", parts } },
    );
  }

  if (difficulty === "標準") {
    const whole = rand(12, 987);
    const tenths = rand(0, 9);
    const hundredths = rand(0, 9);
    const thousandths = rand(1, 9);
    const source = Number(`${whole}.${tenths}${hundredths}${thousandths}`);
    const targetPlace = pick([0.1, 0.01, 0.001]);
    const answer = Math.floor(source / targetPlace + 1e-7) % 10;
    const label = targetPlace === 0.1 ? "小数第一位" : targetPlace === 0.01 ? "小数第二位" : "小数第三位";
    return questionBase(
      5,
      "整数と小数",
      difficulty,
      `${source} の${label}の数字はいくつですか。`,
      answer,
      `小数点のすぐ右が小数第一位、その右が小数第二位、さらに右が小数第三位です。${label}を見ると ${answer} です。`,
      "小数点から右へ、求める位まで数えよう。",
      { numberSense: { kind: "place", source, targetPlace } },
    );
  }

  const source = rand(101, 9999) / 100;
  const direction = Math.random() > 0.5 ? "times" : "divide";
  const steps = pick([2, 3]);
  const scale = 10 ** steps;
  const answer = round(direction === "times" ? source * scale : source / scale, 5);
  return questionBase(
    5,
    "整数と小数",
    difficulty,
    `${source} を${scale}${direction === "times" ? "倍" : "分の1"}にした数はいくつですか。`,
    answer,
    `${scale}は10を${steps}回かけた数です。小数点を${direction === "times" ? "右" : "左"}へ${steps}けた動かすと、${source} → ${answer} です。`,
    `小数点を${direction === "times" ? "右" : "左"}へ${steps}けた動かそう。空いた位には0を入れます。`,
    { numberSense: { kind: "scale", source, direction, steps } },
  );
}

function makeCommonDenominatorQuestion(difficulty: Difficulty, forcedOperator?: "+" | "−"): Question {
  const pairs = difficulty === "基礎"
    ? [[2, 3], [3, 4], [4, 6]]
    : [[3, 4], [4, 6], [6, 8], [6, 9], [8, 12]];
  const [leftDenominator, rightDenominator] = pick(pairs);
  const commonDenominator = lcm(leftDenominator, rightDenominator);
  const operator = forcedOperator ?? (Math.random() > 0.5 ? "+" : "−");
  let leftNumerator = rand(1, leftDenominator - 1);
  let rightNumerator = rand(1, rightDenominator - 1);
  let leftConvertedNumerator = leftNumerator * (commonDenominator / leftDenominator);
  let rightConvertedNumerator = rightNumerator * (commonDenominator / rightDenominator);

  if (operator === "−" && leftConvertedNumerator <= rightConvertedNumerator) {
    leftNumerator = leftDenominator - 1;
    rightNumerator = 1;
    leftConvertedNumerator = leftNumerator * (commonDenominator / leftDenominator);
    rightConvertedNumerator = commonDenominator / rightDenominator;
  }

  const rawNumerator = operator === "+"
    ? leftConvertedNumerator + rightConvertedNumerator
    : leftConvertedNumerator - rightConvertedNumerator;
  const divisor = gcd(rawNumerator, commonDenominator);
  const answerNumerator = rawNumerator / divisor;
  const answerDenominator = commonDenominator / divisor;
  const answerText = answerDenominator === 1 ? String(answerNumerator) : `${answerNumerator}/${answerDenominator}`;
  const leftMultiplier = commonDenominator / leftDenominator;
  const rightMultiplier = commonDenominator / rightDenominator;
  const simplification = divisor > 1
    ? `④ ${rawNumerator}/${commonDenominator} は、分子と分母を最大公約数 ${divisor} で割って ${answerText} に約分します。`
    : `④ ${rawNumerator}/${commonDenominator} は、これ以上約分できません。`;

  return questionBase(
    5,
    "分数の計算",
    difficulty,
    `まず通分してから計算しましょう。${leftNumerator}/${leftDenominator} ${operator} ${rightNumerator}/${rightDenominator} = ?`,
    answerNumerator / answerDenominator,
    `① ${leftDenominator} と ${rightDenominator} の両方の倍数 ${commonDenominator} を共通の分母にします。② ${leftNumerator}/${leftDenominator} は分母を ${leftMultiplier} 倍するので、分子も ${leftMultiplier} 倍して ${leftConvertedNumerator}/${commonDenominator}。${rightNumerator}/${rightDenominator} は分母を ${rightMultiplier} 倍するので、分子も ${rightMultiplier} 倍して ${rightConvertedNumerator}/${commonDenominator} です。③ 分母はそのまま、分子を計算して ${leftConvertedNumerator} ${operator} ${rightConvertedNumerator} = ${rawNumerator}。${simplification} 答えは ${answerText} です。`,
    `${leftDenominator} の倍数と ${rightDenominator} の倍数を並べ、両方にある数を分母にしよう。分母にかけた数と同じ数を、分子にもかけます。`,
    {
      answerText,
      tolerance: 0.0001,
      requireExactFraction: true,
      fractionCommon: {
        operator,
        leftNumerator,
        leftDenominator,
        rightNumerator,
        rightDenominator,
        commonDenominator,
        leftConvertedNumerator,
        rightConvertedNumerator,
      },
    },
  );
}

function makeGrade5(unit = pick(UNITS_5), difficulty?: Difficulty): Question {
  const level = difficulty ?? pick(["基礎", "標準", "応用"] as Difficulty[]);

  if (unit === "整数と小数") return makeIntegerDecimalQuestion(level);

  if (unit === "整数の性質") {
    const a = rand(3, 9);
    const b = rand(a + 1, 15);
    const askMultiple = Math.random() > 0.5;
    if (askMultiple) {
      return questionBase(5, unit, level, `${a} の倍数で、${a * b} より一つ前の倍数はいくつですか。`, a * (b - 1), `${a} の倍数を順に並べると、${a * b} の一つ前は ${a * (b - 1)} です。`, `${a} ずつ小さくしてみよう。`);
    }
    const n = pick([12, 18, 24, 30, 36, 42, 48]);
    const divisors = Array.from({ length: n }, (_, i) => i + 1).filter((v) => n % v === 0);
    const answer = divisors.at(-2) ?? 1;
    return questionBase(5, unit, level, `${n} の約数のうち、${n} の次に大きい約数はいくつですか。`, answer, `${n} をあまりなくわり切れる数を小さい順に並べると、${divisors.join("、")} です。いちばん大きい ${n} の一つ前は ${answer} です。`, `1から順に ${n} をわり、あまりが0になる数を並べよう。` );
  }

  if (unit === "小数のかけ算") {
    const a = rand(12, level === "応用" ? 999 : 199) / 10;
    const b = rand(2, level === "基礎" ? 9 : 49) / 10;
    const ans = round(a * b, 2);
    const aDigits = trimDecimal(a, 1).replace(".", "");
    const bDigits = trimDecimal(b, 1).replace(".", "");
    const decimalPlaces = (String(a).split(".")[1]?.length ?? 0) + (String(b).split(".")[1]?.length ?? 0);
    return questionBase(5, unit, level, `${a} × ${b} = ?`, ans, `① 小数点をいったん外して ${aDigits} × ${bDigits} を計算します。② 積は ${Number(aDigits) * Number(bDigits)}。③ もとの二つの数の小数部分は合わせて${decimalPlaces}けたなので、右から${decimalPlaces}けたの位置に小数点を戻します。答えは ${ans} です。`, "まず小数点を外して整数の筆算をし、最後に二つの数の小数部分のけた数だけ小数点を戻そう。" );
  }

  if (unit === "小数のわり算") {
    const divisorDigit = rand(2, 9);
    const divisor = divisorDigit / 10;
    const useDecimalQuotient = level !== "基礎" || Math.random() > 0.55;
    let quotientTenths = rand(12, level === "応用" ? 99 : 49);
    while (useDecimalQuotient && quotientTenths % 10 === 0) quotientTenths = rand(12, level === "応用" ? 99 : 49);
    const quotient = useDecimalQuotient ? quotientTenths / 10 : Math.max(2, Math.floor(quotientTenths / 10));
    const dividend = trimDecimal(divisor * quotient, 2);
    const normalizedDividend = trimDecimal(Number(dividend) * 10, 1);
    return questionBase(5, unit, level, `${dividend} ÷ ${divisor} = ?`, quotient, `両方を10倍すると、${normalizedDividend} ÷ ${divisorDigit}。移したあとの ${normalizedDividend} の小数点の真上に、商の小数点を打ちます。答えは ${quotient} です。`, "わる数を整数にし、移したあとの小数点の真上に商の小数点を打とう。" );
  }

  if (unit === "分数の計算") {
    return makeCommonDenominatorQuestion(level);
  }

  if (unit === "平均") return makeAverageQuestion(level);

  if (unit === "割合") {
    const total = rand(4, 20) * 50;
    const percent = pick([10, 20, 25, 40, 50, 75]);
    const ans = (total * percent) / 100;
    return questionBase(5, unit, level, `${total} の ${percent}% はいくつですか。`, ans, `① ${percent}% は「全体を100こに分けたうちの${percent}こ分」なので、${percent} ÷ 100 = ${percent / 100} です。② もとにする量 ${total} に割合 ${percent / 100} をかけます。${total} × ${percent / 100} = ${ans}。答えは ${ans} です。`, `${percent}% を小数の ${percent / 100} に直し、もとにする量へかけよう。` );
  }

  if (unit === "図形の面積") {
    const base = rand(4, 20);
    const height = rand(3, 16);
    const triangle = Math.random() > 0.45;
    const ans = triangle ? (base * height) / 2 : base * height;
    return questionBase(5, unit, level, `底辺 ${base}cm、高さ ${height}cm の${triangle ? "三角形" : "平行四辺形"}の面積は何cm²ですか。`, ans, triangle ? `① 底辺と高さをかけると ${base} × ${height} = ${base * height}。② 同じ三角形を二つ合わせると平行四辺形になるので、2でわります。${base * height} ÷ 2 = ${ans}。答えは ${ans}cm²です。` : `平行四辺形は形を移すと、底辺 ${base}cm、高さ ${height}cm の長方形になります。${base} × ${height} = ${ans}。答えは ${ans}cm²です。`, triangle ? "底辺×高さを計算して、最後に2でわろう。" : "ななめの辺ではなく、底辺と垂直な高さをかけよう。", { unitLabel: "cm²" });
  }

  return makeVolumeQuestion(level);
}

function makeAverageQuestion(difficulty: Difficulty): Question {
  if (difficulty === "応用") {
    const average = rand(12, 28);
    const knownValues = [average - 3, average + 2, average - 1];
    const count = 4;
    const total = average * count;
    const knownTotal = knownValues.reduce((sum, value) => sum + value, 0);
    const missingValue = total - knownTotal;
    return questionBase(
      5,
      "平均",
      difficulty,
      `4回のテストの平均は ${average}点です。はじめの3回は ${knownValues[0]}点、${knownValues[1]}点、${knownValues[2]}点でした。4回目は何点ですか。`,
      missingValue,
      `① 平均 ${average}点が4回分あるので、4回の合計は ${average} × ${count} = ${total}点です。② わかっている3回をたすと、${knownValues.join(" + ")} = ${knownTotal}点です。③ 全体の合計から、わかっている分をひきます。${total} − ${knownTotal} = ${missingValue}。4回目は ${missingValue}点です。`,
      `先に「平均 × 個数」で4回分の合計を出します。そこから、わかっている3回の合計をひこう。`,
      {
        unitLabel: "点",
        averageData: { kind: "missing", values: knownValues, count, total, average, unit: "点", missingValue },
      },
    );
  }

  const count = difficulty === "基礎" ? 3 : 4;
  const average = rand(8, difficulty === "基礎" ? 24 : 32);
  const values = count === 3
    ? [average - 3, average + 1, average + 2]
    : [average - 4, average - 1, average + 2, average + 3];
  const total = values.reduce((sum, value) => sum + value, 0);
  const unit = difficulty === "基礎" ? undefined : "点";
  const prompt = difficulty === "基礎"
    ? `${values.join("、")} の${count}つの数の平均はいくつですか。`
    : `4回のゲームの得点は、${values.map((value) => `${value}点`).join("、")}でした。平均は何点ですか。`;
  return questionBase(
    5,
    "平均",
    difficulty,
    prompt,
    average,
    `① 平均にする${count}つの数を全部たします。${values.join(" + ")} = ${total}${unit ?? ""}。② 数がいくつあるか数えると、${count}こです。③ 合計を個数でわります。${total} ÷ ${count} = ${average}。④ みんなを同じ量にならすと、1こ分は ${average}${unit ?? ""}です。`,
    `まず全部をたして合計を出し、次に「いくつの数を平均にするか」を数えよう。平均＝合計÷個数です。`,
    {
      unitLabel: unit,
      averageData: { kind: "equalize", values, count, total, average, unit },
    },
  );
}

function makeVolumeQuestion(difficulty: Difficulty): Question {
  if (difficulty === "基礎") {
    const length = rand(3, 10);
    const width = rand(2, 8);
    const height = rand(2, 7);
    const volume = length * width * height;
    return questionBase(
      5,
      "体積",
      difficulty,
      `たて ${length}cm、横 ${width}cm、高さ ${height}cm の直方体の体積は何cm³ですか。`,
      volume,
      `まず、底の1段に並ぶ1cm³の立方体を数えます。${length} × ${width} = ${length * width}こ。これが ${height}段あるので、${length * width} × ${height} = ${volume}。答えは ${volume}cm³です。`,
      "最初に「たて×横」で1段分を求め、それを高さの段数だけかけよう。",
      {
        unitLabel: "cm³",
        volume: { kind: "rectangular", length, width, height, unit: "cm", volume },
      },
    );
  }

  if (difficulty === "標準" && Math.random() > 0.45) {
    const side = rand(3, 10);
    const volume = side ** 3;
    return questionBase(
      5,
      "体積",
      difficulty,
      `一辺が ${side}cm の立方体の体積は何cm³ですか。`,
      volume,
      `立方体は、たて・横・高さがすべて ${side}cmです。1段分は ${side} × ${side} = ${side * side}こ。${side}段重なるので、${side * side} × ${side} = ${volume}。答えは ${volume}cm³です。`,
      "立方体は、同じ長さを3回かけます。",
      {
        unitLabel: "cm³",
        volume: { kind: "cube", length: side, width: side, height: side, unit: "cm", volume },
      },
    );
  }

  if (difficulty === "応用") {
    const length = rand(4, 12);
    const width = rand(2, 8);
    const height = rand(2, 9);
    const baseArea = length * width;
    const volume = baseArea * height;
    return questionBase(
      5,
      "体積",
      difficulty,
      `たて ${length}cm、横 ${width}cm の直方体の体積は ${volume}cm³です。高さは何cmですか。`,
      height,
      `たて×横で、底の1段分を求めます。${length} × ${width} = ${baseArea}。全部で ${volume}cm³あるので、段の数は ${volume} ÷ ${baseArea} = ${height}。高さは ${height}cmです。`,
      "体積÷（たて×横）で、高さを求めよう。",
      {
        unitLabel: "cm",
        volume: { kind: "missingHeight", length, width, height, unit: "cm", volume },
      },
    );
  }

  const length = rand(4, 14);
  const width = rand(3, 9);
  const height = rand(2, 8);
  const volume = length * width * height;
  return questionBase(
    5,
    "体積",
    difficulty,
    `直方体の水そうは、たて ${length}cm、横 ${width}cm、深さ ${height}cmです。水そういっぱいの体積は何cm³ですか。`,
    volume,
    `底の1段分は ${length} × ${width} = ${length * width}cm²です。その段が深さの ${height}段分あるので、${length * width} × ${height} = ${volume}。答えは ${volume}cm³です。`,
    "水そうの深さを「高さ」と考え、たて×横×深さで求めよう。",
    {
      story: true,
      unitLabel: "cm³",
      volume: { kind: "rectangular", length, width, height, unit: "cm", volume },
    },
  );
}

function makeStory(grade?: Grade, difficulty?: Difficulty, forcedKind?: number): Question {
  const g = grade ?? (Math.random() > 0.55 ? 4 : 5);
  const level = difficulty ?? pick(["基礎", "標準", "応用"] as Difficulty[]);

  if (g === 4) {
    const kind = forcedKind === undefined ? rand(0, 3) : ((forcedKind % 4) + 4) % 4;
    if (kind === 0) {
      const boxes = rand(3, 12);
      const each = rand(12, 48);
      return questionBase(4, "文章題・かけ算", level, `1箱にクッキーが ${each} 枚ずつ入っています。${boxes} 箱では、全部で何枚になりますか。`, each * boxes, `1箱分の ${each} 枚が ${boxes} 箱あるので、${each} × ${boxes} = ${each * boxes} 枚です。`, "同じ数がいくつ分あるかを考えよう。", { story: true, unitLabel: "枚" });
    }
    if (kind === 1) {
      const people = rand(3, 9);
      const each = rand(4, 15);
      const total = people * each;
      return questionBase(4, "文章題・わり算", level, `${total} 本の色えんぴつを ${people} 人で同じ数ずつ分けます。1人分は何本ですか。`, each, `${total} ÷ ${people} = ${each}。1人分は ${each} 本です。`, "全部の数を人数でわろう。", { story: true, unitLabel: "本" });
    }
    if (kind === 2) {
      const total = rand(20, 80);
      const used = rand(5, total - 5);
      return questionBase(4, "文章題・ひき算", level, `図書室に新しい本が ${total} 冊届き、そのうち ${used} 冊を棚に並べました。残りは何冊ですか。`, total - used, `${total} − ${used} = ${total - used}。残りは ${total - used} 冊です。`, "最初の数から、並べた数をひこう。", { story: true, unitLabel: "冊" });
    }
    const length = rand(6, 18);
    const width = rand(3, 12);
    return questionBase(4, "文章題・面積", level, `たて ${length}m、横 ${width}m の長方形の花だんがあります。面積は何m²ですか。`, length * width, `長方形の面積は、たて×横。${length} × ${width} = ${length * width}m²です。`, "たてと横をかけよう。", { story: true, unitLabel: "m²" });
  }

  const kind = forcedKind === undefined ? rand(0, 5) : ((forcedKind % 6) + 6) % 6;
  if (kind === 0) {
    const price = rand(4, 24) * 100;
    const percent = pick([10, 20, 25, 30]);
    const ans = (price * percent) / 100;
    return questionBase(5, "文章題・割合", level, `${price} 円の文房具が ${percent}%引きです。値引きされる金額は何円ですか。`, ans, `求めるのは、値引き後の値段ではなく「引かれる金額」です。① ${percent}% を小数にすると ${percent / 100}。② もとの値段にかけて、${price} × ${percent / 100} = ${ans}。値引きされる金額は ${ans}円です。`, "何を聞かれているか確認しよう。値引き額＝もとの値段×割合。", { story: true, unitLabel: "円" });
  }
  if (kind === 1) {
    const speed = rand(3, 6);
    const hours = rand(2, 8) / 2;
    const ans = round(speed * hours, 1);
    return questionBase(5, "文章題・速さ", level, `分速 ${speed * 10}m で ${hours * 10} 分歩きました。進んだ道のりは何mですか。`, ans * 100, `「1分に ${speed * 10}m」が「${hours * 10}分」あるので、かけ算です。${speed * 10} × ${hours * 10} = ${ans * 100}。進んだ道のりは ${ans * 100}mです。`, "道のり＝1分に進む長さ×歩いた時間。単位がどちらも「分」になっているか確かめよう。", { story: true, unitLabel: "m" });
  }
  if (kind === 2) {
    const avg = rand(12, 30);
    const a = avg - 3;
    const b = avg + 1;
    const c = avg + 2;
    return questionBase(5, "文章題・平均", level, `3日間に読んだページ数は、${a}ページ、${b}ページ、${c}ページでした。1日平均は何ページですか。`, avg, `① 3日分を全部たすと ${a} + ${b} + ${c} = ${a + b + c}ページ。② 合計を日数の3でわり、${a + b + c} ÷ 3 = ${avg}。1日平均は ${avg}ページです。`, "平均＝合計÷個数。この問題の個数は「3日」です。", { story: true, unitLabel: "ページ" });
  }
  if (kind === 3) {
    const bottles = rand(2, 6);
    const ans = rand(2, 12) / 10;
    const liters = round(ans * bottles, 1);
    return questionBase(5, "文章題・小数", level, `${liters}L のジュースを ${bottles} 本のびんに同じ量ずつ分けます。1本は何Lですか。`, ans, `全部の ${liters}L を ${bottles}本へ同じ量ずつ分けるので、わり算です。${liters} ÷ ${bottles} = ${ans}。1本には ${ans}Lずつ入ります。`, "全部の量÷びんの本数＝1本分の量。", { story: true, unitLabel: "L" });
  }
  if (kind === 4) {
    const base = rand(6, 18);
    const height = rand(4, 14);
    return questionBase(5, "文章題・面積", level, `三角形の旗があります。底辺は ${base}cm、高さは ${height}cm です。この旗の面積は何cm²ですか。`, (base * height) / 2, `三角形を同じ形でもう一つ合わせると、底辺 ${base}cm、高さ ${height}cm の平行四辺形になります。${base} × ${height} ÷ 2 = ${(base * height) / 2}。旗の面積は ${(base * height) / 2}cm²です。`, "三角形の面積＝底辺×高さ÷2。ななめの辺は使いません。", { story: true, unitLabel: "cm²" });
  }
  const length = rand(4, 12);
  const width = rand(3, 8);
  const height = rand(2, 7);
  const volume = length * width * height;
  return questionBase(5, "文章題・体積", level, `たて ${length}cm、横 ${width}cm、高さ ${height}cm の箱があります。この箱の体積は何cm³ですか。`, volume, `① 底の1段分は ${length} × ${width} = ${length * width}cm²。② その段が高さの ${height}段あるので、${length * width} × ${height} = ${volume}。箱の体積は ${volume}cm³です。`, "底の1段分を「たて×横」で出し、高さの段数をかけよう。", { story: true, unitLabel: "cm³", volume: { kind: "rectangular", length, width, height, unit: "cm", volume } });
}

function mastery(stats?: { correct: number; total: number }) {
  if (!stats || stats.total === 0) return 0;
  return Math.round((stats.correct / stats.total) * 100);
}

function makeSession(mode: Mode, progress: SavedProgress): Question[] {
  const weak4 = UNITS_4.filter((unit) => mastery(progress.units[`4-${unit}`]) < 70);
  const ranked5 = [...UNITS_5].sort((a, b) => {
    const aStats = progress.units[`5-${a}`];
    const bStats = progress.units[`5-${b}`];
    const scoreDifference = mastery(aStats) - mastery(bStats);
    if (scoreDifference !== 0) return scoreDifference;
    return (aStats?.total ?? 0) - (bStats?.total ?? 0);
  });
  const ranked5WithoutDailyFeatured = ranked5.filter((unit) => unit !== "分数の計算" && unit !== "平均");
  const storyOffset = rand(0, 5);
  const questions: Question[] = [];

  for (let i = 0; i < 10; i += 1) {
    const level: Difficulty = i < 3 ? "基礎" : i < 8 ? "標準" : "応用";
    if (mode === "grade4") questions.push(makeGrade4(pick(weak4.length ? weak4 : UNITS_4), level));
    else if (mode === "grade5") questions.push(makeGrade5(ranked5[i % ranked5.length], level));
    else if (mode === "story") questions.push(makeStory(i < 2 ? 4 : 5, level, storyOffset + i));
    else if (mode === "volume") questions.push(makeVolumeQuestion(level));
    else if (mode === "numberSense") questions.push(makeIntegerDecimalQuestion(level));
    else if (mode === "average") {
      const averageLevel: Difficulty = i < 4 ? "基礎" : i < 8 ? "標準" : "応用";
      questions.push(makeAverageQuestion(averageLevel));
    }
    else if (mode === "longDivide") questions.push(makeLongDivisionQuestion(level, i % 2 === 1));
    else if (mode === "written") {
      if (i < 2) questions.push(i === 0 ? makeGrade4("かけ算", "標準") : makeLongDivisionQuestion("標準", true));
      else {
        const fifthStep = i - 2;
        const fifthLevel: Difficulty = fifthStep < 2 ? "基礎" : fifthStep < 6 ? "標準" : "応用";
        questions.push(makeGrade5(fifthStep % 2 === 0 ? "小数のかけ算" : "小数のわり算", fifthLevel));
      }
    }
    else if (mode === "diagnostic") {
      questions.push(i < 8 ? makeGrade4(UNITS_4[i], i < 4 ? "基礎" : "標準") : makeStory(4, "標準"));
    } else {
      if (i === 0) questions.push(makeGrade4(pick(weak4.length ? weak4 : UNITS_4), "基礎"));
      else if (i === 1) questions.push(makeCommonDenominatorQuestion("基礎", Math.random() > 0.5 ? "+" : "−"));
      else if (i === 2) questions.push(makeAverageQuestion("基礎"));
      else if (i < 7) questions.push(makeGrade5(ranked5WithoutDailyFeatured[(i - 3) % ranked5WithoutDailyFeatured.length], level));
      else questions.push(makeStory(5, level, storyOffset + i - 7));
    }
  }
  return questions;
}

function parseAnswer(value: string) {
  const normalized = value.trim().replace(/,/g, "").replace(/／/g, "/").replace(/−/g, "-");
  if (normalized.includes("/")) {
    const [a, b] = normalized.split("/").map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return a / b;
  }
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

function isCorrect(input: string, question: Question) {
  if (question.remainder !== undefined) {
    const normalized = input.trim().replace(/余り/g, "あまり");
    const match = normalized.match(/^(\d+)\s*あまり\s*(\d+)$/);
    return Boolean(match) && Number(match?.[1]) === question.answer && Number(match?.[2]) === question.remainder;
  }
  if (question.requireExactFraction) {
    const normalized = input.trim().replace(/／/g, "/");
    if (!question.answerText.includes("/")) return normalized === question.answerText;
    const match = normalized.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (!match || Number(match[2]) === 0) return false;
    return `${Number(match[1])}/${Number(match[2])}` === question.answerText;
  }
  const value = parseAnswer(input);
  return Number.isFinite(value) && Math.abs(value - question.answer) <= (question.tolerance ?? 0.001);
}

function progressPercent(progress: SavedProgress, grade: Grade) {
  const units = grade === 4 ? UNITS_4 : UNITS_5;
  const scores = units.map((unit) => mastery(progress.units[`${grade}-${unit}`]));
  return Math.round(scores.reduce((sum, value) => sum + value, 0) / units.length);
}

function AppIcon({ kind }: { kind: "review" | "learn" | "story" }) {
  return <span className={`app-icon app-icon-${kind}`} aria-hidden="true">{kind === "review" ? "▤" : kind === "learn" ? "△" : "≡"}</span>;
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState<Mode>("today");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [fractionStage, setFractionStage] = useState<"common" | "calculate">("common");
  const [commonStep, setCommonStep] = useState(0);
  const [commonStepInput, setCommonStepInput] = useState("");
  const [commonStepFeedback, setCommonStepFeedback] = useState<"wrong" | null>(null);
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [progress, setProgress] = useState<SavedProgress>(EMPTY_PROGRESS);
  const [ready, setReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"loading" | "saved" | "offline">("loading");
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const answerRef = useRef<HTMLInputElement>(null);
  const commonStepRef = useRef<HTMLInputElement>(null);
  const studyStartedAtRef = useRef<number | null>(null);
  const studyDateRef = useRef("");
  const sessionSecondsRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    async function loadProgress() {
      let localProgress: unknown = EMPTY_PROGRESS;
      try {
        const saved = localStorage.getItem("rinchan-math-progress");
        if (saved) localProgress = JSON.parse(saved);
      } catch {
        localProgress = EMPTY_PROGRESS;
      }

      let remoteProgress: unknown = EMPTY_PROGRESS;
      try {
        const response = await fetch("/api/progress", { cache: "no-store" });
        if (!response.ok) throw new Error("記録を読み込めませんでした");
        const data = await response.json() as { progress?: unknown };
        remoteProgress = data.progress ?? EMPTY_PROGRESS;
      } catch {
        if (!cancelled) setSyncStatus("offline");
      }

      const merged = reconcileUncountedToday(mergeProgress(remoteProgress, localProgress));
      if (cancelled) return;
      setProgress(merged);
      localStorage.setItem("rinchan-math-progress", JSON.stringify(merged));
      setReady(true);
    }
    loadProgress();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem("rinchan-math-progress", JSON.stringify(progress));
    let active = true;
    async function saveProgress() {
      try {
        const response = await fetch("/api/progress", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress }),
          keepalive: true,
        });
        if (!response.ok) throw new Error("記録を保存できませんでした");
        if (active) setSyncStatus("saved");
      } catch {
        if (active) setSyncStatus("offline");
      }
    }
    void saveProgress();
    return () => { active = false; };
  }, [progress, ready]);

  useEffect(() => {
    if (screen !== "quiz" || feedback) return;
    if (questions[index]?.fractionCommon && fractionStage === "common") commonStepRef.current?.focus();
    else answerRef.current?.focus();
  }, [screen, index, feedback, fractionStage, commonStep, questions]);

  useEffect(() => {
    if (screen !== "quiz") return;

    const begin = () => {
      if (document.visibilityState !== "visible" || studyStartedAtRef.current !== null) return;
      studyStartedAtRef.current = Date.now();
      studyDateRef.current = todayKey();
    };

    const flush = () => {
      const started = studyStartedAtRef.current;
      if (started === null) return;
      const now = Date.now();
      const elapsed = Math.floor((now - started) / 1000);
      if (elapsed < 1) return;
      studyStartedAtRef.current = now;
      const key = studyDateRef.current || todayKey();
      studyDateRef.current = todayKey();
      sessionSecondsRef.current += elapsed;
      setSessionSeconds(sessionSecondsRef.current);
      setProgress((old) => {
        const currentDay = old.daily[key] ?? { questions: 0, correct: 0, seconds: 0 };
        return {
          ...old,
          daily: {
            ...old.daily,
            [key]: { ...currentDay, seconds: currentDay.seconds + elapsed },
          },
        };
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
        studyStartedAtRef.current = null;
      } else {
        begin();
      }
    };

    begin();
    const timer = window.setInterval(flush, 10000);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      flush();
      studyStartedAtRef.current = null;
    };
  }, [screen]);

  const current = questions[index];
  const fractionCommon = current?.fractionCommon;
  const leftCommonMultiples = fractionCommon
    ? Array.from({ length: fractionCommon.commonDenominator / fractionCommon.leftDenominator }, (_, step) => fractionCommon.leftDenominator * (step + 1))
    : [];
  const rightCommonMultiples = fractionCommon
    ? Array.from({ length: fractionCommon.commonDenominator / fractionCommon.rightDenominator }, (_, step) => fractionCommon.rightDenominator * (step + 1))
    : [];
  const commonStepTitles = ["一つ目の分母の倍数", "二つ目の分母の倍数", "共通の分母", "一つ目の分数を通分", "二つ目の分数を通分"];
  const commonStepHints = fractionCommon ? [
    `${fractionCommon.leftDenominator} ずつ足して、次の倍数を考えよう。`,
    `${fractionCommon.rightDenominator} ずつ足して、次の倍数を考えよう。`,
    "上の二つの列を見比べ、どちらにも出てきた数を入れよう。",
    `分母は ${fractionCommon.leftDenominator} から ${fractionCommon.commonDenominator} へ ${fractionCommon.commonDenominator / fractionCommon.leftDenominator} 倍。分子にも同じ数をかけよう。`,
    `分母は ${fractionCommon.rightDenominator} から ${fractionCommon.commonDenominator} へ ${fractionCommon.commonDenominator / fractionCommon.rightDenominator} 倍。分子にも同じ数をかけよう。`,
  ] : [];
  const isFractionQuestion = current?.unit.includes("分数") ?? false;
  const isRemainderQuestion = current?.remainder !== undefined;
  const isPuzzleQuestion = Boolean(current?.puzzle);
  const answerComplete = isRemainderQuestion ? /^\d+\s*あまり\s*\d+$/.test(input) : Boolean(input.trim());
  const scoredTotal = Math.max(0, progress.total - progress.unscored);
  const accuracy = scoredTotal ? Math.round((progress.correct / scoredTotal) * 100) : 0;
  const weeklyTotal = useMemo(
    () => Array.from({ length: 7 }, (_, i) => progress.weekly[dateOffset(-i)] ?? 0).reduce((a, b) => a + b, 0),
    [progress.weekly],
  );
  const grade4Progress = progressPercent(progress, 4);
  const grade5Progress = progressPercent(progress, 5);
  const storyStats = Object.entries(progress.units).filter(([key]) => key.includes("文章題"));
  const storyTotal = storyStats.reduce((sum, [, value]) => sum + value.total, 0);
  const storyCorrect = storyStats.reduce((sum, [, value]) => sum + value.correct, 0);
  const storyProgress = storyTotal ? Math.round((storyCorrect / storyTotal) * 100) : 0;
  const today = todayKey();
  const todayStats = progress.daily[today] ?? { questions: 0, correct: 0, seconds: 0 };
  const todayDone = Boolean(todayStats.dailyGoalCompleted);
  const dailyHistory = Array.from({ length: 7 }, (_, i) => {
    const key = dateOffset(-i);
    return { key, ...(progress.daily[key] ?? { questions: 0, correct: 0, seconds: 0 }) };
  });

  function start(nextMode: Mode) {
    const next = makeSession(nextMode, progress);
    setMode(nextMode);
    setQuestions(next);
    setIndex(0);
    setInput("");
    setFractionStage("common");
    setCommonStep(0);
    setCommonStepInput("");
    setCommonStepFeedback(null);
    setFeedback(null);
    setShowHint(false);
    setAnswers([]);
    sessionSecondsRef.current = 0;
    setSessionSeconds(0);
    setScreen("quiz");
  }

  function submitCommonDenominator(event: FormEvent) {
    event.preventDefault();
    const data = current?.fractionCommon;
    if (!data) return;
    const expectedAnswers = [
      data.commonDenominator,
      data.commonDenominator,
      data.commonDenominator,
      data.leftConvertedNumerator,
      data.rightConvertedNumerator,
    ];
    const correct = Number(commonStepInput) === expectedAnswers[commonStep];
    if (!correct) {
      setCommonStepFeedback("wrong");
      return;
    }
    setCommonStepFeedback(null);
    setShowHint(false);
    setCommonStepInput("");
    if (commonStep < expectedAnswers.length - 1) {
      setCommonStep((value) => value + 1);
      window.setTimeout(() => commonStepRef.current?.focus(), 0);
    } else {
      setFractionStage("calculate");
      window.setTimeout(() => answerRef.current?.focus(), 0);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!current || feedback || !input.trim()) return;
    const correct = isCorrect(input, current);
    setFeedback(correct ? "correct" : "wrong");
    setAnswers((items) => [...items, { question: current, input, correct }]);
    const key = todayKey();
    const yesterday = dateOffset(-1);
    setProgress((old) => {
      const currentDay = old.daily[key] ?? { questions: 0, correct: 0, seconds: 0 };
      const unitKey = `${current.grade}-${current.unit}`;
      const currentUnit = old.units[unitKey] ?? { correct: 0, total: 0 };
      return {
        ...old,
        total: old.total + 1,
        correct: old.correct + (correct ? 1 : 0),
        streak: old.lastStudyDate === key
          ? old.streak
          : old.lastStudyDate === yesterday
            ? old.streak + 1
            : 1,
        lastStudyDate: key,
        weekly: { ...old.weekly, [key]: (old.weekly[key] ?? 0) + 1 },
        units: {
          ...old.units,
          [unitKey]: {
            correct: currentUnit.correct + (correct ? 1 : 0),
            total: currentUnit.total + 1,
          },
        },
        daily: {
          ...old.daily,
          [key]: {
            ...currentDay,
            questions: currentDay.questions + 1,
            correct: currentDay.correct + (correct ? 1 : 0),
          },
        },
      };
    });
  }

  function nextQuestion() {
    if (feedback !== "correct") return;
    if (index < questions.length - 1) {
      setIndex((value) => value + 1);
      setInput("");
      setFractionStage("common");
      setCommonStep(0);
      setCommonStepInput("");
      setCommonStepFeedback(null);
      setFeedback(null);
      setShowHint(false);
      return;
    }

    const key = todayKey();
    setProgress((old) => {
      const currentDay = old.daily[key] ?? { questions: 0, correct: 0, seconds: 0 };
      return {
        ...old,
        daily: {
          ...old.daily,
          [key]: {
            ...currentDay,
            dailyGoalCompleted: Boolean(currentDay.dailyGoalCompleted || mode === "today"),
          },
        },
      };
    });
    setScreen("result");
  }

  function retryCurrentQuestion() {
    setInput("");
    setFeedback(null);
    setShowHint(true);
  }

  function retryWrong() {
    const missed = answers.filter((answer) => !answer.correct).map((answer) => {
      const q = answer.question;
      if (q.puzzle?.variant === "large") return makeLargeMissingQuestion(q.puzzle.kind, q.difficulty);
      if (q.puzzle && q.grade === 5) return makeMissingGrade5Question(q.puzzle.kind, q.difficulty);
      if (q.puzzle) return makeMissingQuestion(q.puzzle.kind, q.difficulty);
      if (q.unit === "3桁÷2桁の筆算") return makeLongDivisionQuestion(q.difficulty, q.remainder !== undefined);
      if (q.unit === "体積") return makeVolumeQuestion(q.difficulty);
      if (q.unit === "整数と小数") return makeIntegerDecimalQuestion(q.difficulty);
      return q.story ? makeStory(q.grade, q.difficulty) : q.grade === 4 ? makeGrade4(q.unit.replace(/^文章題・/, ""), q.difficulty) : makeGrade5(q.unit.replace(/^文章題・/, ""), q.difficulty);
    });
    const next = missed.length ? missed : makeSession(mode, progress).slice(0, 5);
    setQuestions(next);
    setIndex(0);
    setInput("");
    setFractionStage("common");
    setCommonStep(0);
    setCommonStepInput("");
    setCommonStepFeedback(null);
    setFeedback(null);
    setShowHint(false);
    setAnswers([]);
    sessionSecondsRef.current = 0;
    setSessionSeconds(0);
    setScreen("quiz");
  }

  if (screen === "quiz" && current) {
    return (
      <main className="app-shell quiz-shell">
        <header className="topbar compact">
          <button className="brand brand-button" onClick={() => setScreen("home")} aria-label="ホームへ戻る">
            <span className="math-mark" aria-hidden="true"><b>＋</b><i>÷</i></span>
            <span>りんちゃんの算数教室</span>
          </button>
          <div className="quiz-header-stats">
            <span className="study-timer">⏱ {formatStudyTime(sessionSeconds)}</span>
            <span className="quiz-count">{index + 1} / {questions.length}</span>
          </div>
        </header>

        <section className="quiz-wrap">
          <div className="quiz-progress" aria-label={`問題 ${index + 1} / ${questions.length}`}>
            <span style={{ width: `${((index + (feedback === "correct" ? 1 : 0)) / questions.length) * 100}%` }} />
          </div>
          <div className="question-meta">
            <span>{current.grade}年生</span>
            <span>{current.unit}</span>
            <span className={`difficulty difficulty-${current.difficulty}`}>{current.difficulty}</span>
          </div>
          <article className="question-card">
            <p className="eyebrow">{MODE_LABELS[mode]}</p>
            <h1>{current.prompt}</h1>
            {current.puzzle && <PuzzleVisual puzzle={current.puzzle} />}

            {current.fractionCommon && fractionStage === "common" ? (
              <form onSubmit={submitCommonDenominator} className="answer-form common-denominator-form">
                <div className="fraction-stage-heading">
                  <span>{commonStep + 1}</span>
                  <div><strong>{commonStepTitles[commonStep]}</strong><small>通分の練習 {commonStep + 1} / 5　□は一つずつです。</small></div>
                </div>

                {commonStep > 0 && (
                  <div className="fraction-step-history" aria-label="ここまでにできた通分">
                    <strong>ここまでできたよ</strong>
                    {commonStep >= 1 && <p>✓ {current.fractionCommon.leftDenominator} の倍数：{leftCommonMultiples.join("、")}</p>}
                    {commonStep >= 2 && <p>✓ {current.fractionCommon.rightDenominator} の倍数：{rightCommonMultiples.join("、")}</p>}
                    {commonStep >= 3 && <p>✓ 共通の分母：{current.fractionCommon.commonDenominator}</p>}
                    {commonStep >= 4 && <p>✓ {current.fractionCommon.leftNumerator}/{current.fractionCommon.leftDenominator} ＝ {current.fractionCommon.leftConvertedNumerator}/{current.fractionCommon.commonDenominator}</p>}
                  </div>
                )}

                <div className="single-hole-card">
                  {commonStep === 0 && (
                    <>
                      <span>{current.fractionCommon.leftDenominator} の倍数を小さい順に並べます</span>
                      <strong>{leftCommonMultiples.slice(0, -1).join("、")}、□</strong>
                    </>
                  )}
                  {commonStep === 1 && (
                    <>
                      <span>{current.fractionCommon.rightDenominator} の倍数を小さい順に並べます</span>
                      <strong>{rightCommonMultiples.slice(0, -1).join("、")}、□</strong>
                    </>
                  )}
                  {commonStep === 2 && (
                    <>
                      <span>二つの倍数に共通する数を選びます</span>
                      <strong>共通の分母は □</strong>
                    </>
                  )}
                  {commonStep === 3 && (
                    <>
                      <span>分母にかけた数を、分子にもかけます</span>
                      <strong>{current.fractionCommon.leftNumerator}/{current.fractionCommon.leftDenominator} ＝ □/{current.fractionCommon.commonDenominator}</strong>
                      <small>分母：{current.fractionCommon.leftDenominator} × {current.fractionCommon.commonDenominator / current.fractionCommon.leftDenominator} ＝ {current.fractionCommon.commonDenominator}</small>
                    </>
                  )}
                  {commonStep === 4 && (
                    <>
                      <span>もう一つの分数も同じようにします</span>
                      <strong>{current.fractionCommon.rightNumerator}/{current.fractionCommon.rightDenominator} ＝ □/{current.fractionCommon.commonDenominator}</strong>
                      <small>分母：{current.fractionCommon.rightDenominator} × {current.fractionCommon.commonDenominator / current.fractionCommon.rightDenominator} ＝ {current.fractionCommon.commonDenominator}</small>
                    </>
                  )}
                </div>

                <label htmlFor="common-step-answer">□に入る数</label>
                <div className="single-hole-answer">
                  <input
                    ref={commonStepRef}
                    id="common-step-answer"
                    value={commonStepInput}
                    onChange={(event) => { setCommonStepInput(event.target.value); setCommonStepFeedback(null); }}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    placeholder="□"
                    aria-label={`${commonStepTitles[commonStep]}の答え`}
                  />
                </div>
                {commonStepFeedback === "wrong" && <p className="common-step-error" role="alert">もう一度確かめよう。{commonStepHints[commonStep]}</p>}
                <div className="quiz-actions">
                  <button type="button" className="hint-button" onClick={() => setShowHint((value) => !value)}>ヒントを見る</button>
                  <button className="primary-button check-button" disabled={!commonStepInput}>答えを確かめる</button>
                </div>
              </form>
            ) : (
            <form onSubmit={submit} className="answer-form">
              {current.fractionCommon && (
                <div className="common-step-complete">
                  <span>✓</span>
                  <div>
                    <strong>通分できました</strong>
                    <p>{current.fractionCommon.leftConvertedNumerator}/{current.fractionCommon.commonDenominator} {current.fractionCommon.operator} {current.fractionCommon.rightConvertedNumerator}/{current.fractionCommon.commonDenominator}</p>
                  </div>
                </div>
              )}
              {current.fractionCommon && <div className="fraction-stage-heading calculation-stage"><span>6</span><div><strong>最後に分子を計算しよう</strong><small>分母はそのまま。答えは約分します。</small></div></div>}
              <label htmlFor="answer">答え</label>
              <div className="answer-row">
                <input
                  ref={answerRef}
                  id="answer"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                  disabled={Boolean(feedback)}
                  placeholder="ここに入力"
                  aria-describedby="answer-help"
                />
                {isFractionQuestion && (
                  <button
                    type="button"
                    className="fraction-slash-button"
                    onClick={() => {
                      setInput((value) => value.includes("/") ? value : `${value}/`);
                      answerRef.current?.focus();
                    }}
                    disabled={Boolean(feedback) || input.includes("/")}
                    aria-label="分数の斜線を入力"
                  >
                    ／
                  </button>
                )}
                {isRemainderQuestion && (
                  <button
                    type="button"
                    className="remainder-button"
                    onClick={() => {
                      setInput((value) => value.includes("あまり") ? value : `${value}あまり`);
                      answerRef.current?.focus();
                    }}
                    disabled={Boolean(feedback) || input.includes("あまり")}
                    aria-label="あまりを入力"
                  >
                    あまり
                  </button>
                )}
                {current.unitLabel && <span className="answer-unit">{current.unitLabel}</span>}
              </div>
              <p id="answer-help" className="answer-help">
                {isFractionQuestion ? "分子を入れて「／」を押し、分母を入れてね（例：3／4）" : isRemainderQuestion ? "商を入れて「あまり」を押し、あまりを入力してね（例：8あまり14）" : isPuzzleQuestion ? "□に入る 0〜9 の数字を1つ入力してください" : "数字を入力してください"}
              </p>

              {!feedback && (
                <div className="quiz-actions">
                  <button type="button" className="hint-button" onClick={() => setShowHint((value) => !value)}>
                    ヒントを見る
                  </button>
                  <button className="primary-button check-button" disabled={!answerComplete}>答え合わせ</button>
                </div>
              )}
            </form>
            )}

            {showHint && !feedback && (
              <aside className="hint-box">
                <div className="teaching-heading"><span aria-hidden="true">✎</span><strong>{current.fractionCommon && fractionStage === "common" ? `いまの一問のヒント` : current.puzzle ? "筆算の順番ヒント" : "図で考えるヒント"}</strong></div>
                {current.fractionCommon && fractionStage === "common" ? (
                  <div className="single-step-hint"><strong>{commonStepTitles[commonStep]}</strong><p>{commonStepHints[commonStep]}</p></div>
                ) : (
                  <>
                    {current.puzzle ? <PuzzleVisual puzzle={current.puzzle} /> : <LearningVisual question={current} />}
                    {!current.puzzle && hasWrittenMethod(current) && <WrittenMethod question={current} />}
                    <ol className="teaching-steps">
                      {(current.puzzle ? current.puzzle.hintSteps : hintSteps(current)).map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
                    </ol>
                  </>
                )}
              </aside>
            )}

            {feedback && (
              <aside className={`feedback-box ${feedback}`} aria-live="polite">
                <div className="feedback-title">
                  <span aria-hidden="true">{feedback === "correct" ? "○" : "△"}</span>
                  <strong>{feedback === "correct" ? "正解！ よくできました" : "おしい。ここを確かめよう"}</strong>
                </div>
                {current.puzzle ? (
                  <>
                    {feedback === "wrong" && <p className="correct-answer">答え：{current.answerText}</p>}
                    <div className="why-heading">筆算を順番に確かめよう</div>
                    <PuzzleVisual puzzle={current.puzzle} reveal />
                    <ol className="teaching-steps puzzle-solution-steps">
                      {current.puzzle.solutionSteps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
                    </ol>
                  </>
                ) : feedback === "wrong" ? (
                  <>
                    <p className="correct-answer">答え：{current.answerText}{current.unitLabel ?? ""}</p>
                    <div className="why-heading">どうしてこの答えになるの？</div>
                    <LearningVisual question={current} reveal />
                    {hasWrittenMethod(current) && <WrittenMethod question={current} reveal />}
                    <div className="reason-copy"><strong>図の意味</strong><p>{whyText(current)}</p></div>
                    <div className="reason-copy calculation-copy"><strong>計算すると</strong><p>{current.explanation}</p></div>
                  </>
                ) : (
                  <>
                    <div className="why-heading">解き方を順番に確かめよう</div>
                    <LearningVisual question={current} reveal />
                    {hasWrittenMethod(current) && <WrittenMethod question={current} reveal />}
                    <div className="reason-copy"><strong>考え方</strong><p>{whyText(current)}</p></div>
                    <div className="reason-copy calculation-copy"><strong>順番に計算すると</strong><p>{current.explanation}</p></div>
                  </>
                )}
                {feedback === "correct" ? (
                  <button className="primary-button next-button" onClick={nextQuestion}>
                    {index === questions.length - 1 ? "結果を見る" : "次の問題へ"}
                  </button>
                ) : (
                  <>
                    <p className="retry-note">正解するまで、同じ問題に挑戦します。</p>
                    <button className="primary-button next-button" onClick={retryCurrentQuestion}>
                      もう一度とく
                    </button>
                  </>
                )}
              </aside>
            )}
          </article>
        </section>
      </main>
    );
  }

  if (screen === "result") {
    const sessionCorrect = answers.filter((answer) => answer.correct).length;
    const percent = Math.round((sessionCorrect / Math.max(answers.length, 1)) * 100);
    return (
      <main className="app-shell result-shell">
        <header className="topbar compact">
          <button className="brand brand-button" onClick={() => setScreen("home")}>
            <span className="math-mark" aria-hidden="true"><b>＋</b><i>÷</i></span>
            <span>りんちゃんの算数教室</span>
          </button>
        </header>
        <section className="result-wrap">
          <article className="result-card">
            <span className={`result-badge ${mode === "today" ? "hanamaru-result" : ""}`} aria-hidden="true">{mode === "today" ? "💮" : "✓"}</span>
            <p className="eyebrow">{MODE_LABELS[mode]} 完了</p>
            <h1>{sessionCorrect} / {answers.length} 問 正解</h1>
            {mode === "today" && <p className="today-complete-message"><strong>きょうの10問、できました！</strong><span>ホームにも花丸がつきました。</span></p>}
            <p className="result-message">{percent >= 80 ? "しっかり身についています。次へ進もう。" : percent >= 50 ? "できたところが増えました。間違い直しで強くなれます。" : "今わからないところが見つかった。それが最初の一歩です。"}</p>
            <div className="session-time">今回の勉強時間　<strong>{formatStudyTime(sessionSeconds)}</strong></div>

            <div className="result-list">
              {answers.map((answer, i) => (
                <div key={answer.question.id} className={answer.correct ? "result-ok" : "result-miss"}>
                  <span>{answer.correct ? "○" : "△"}</span>
                  <div><strong>問題 {i + 1}・{answer.question.unit}</strong><p>{answer.correct ? "正解" : `答え ${answer.question.answerText}${answer.question.unitLabel ?? ""}`}</p></div>
                </div>
              ))}
            </div>

            <div className="result-actions">
              {answers.some((answer) => !answer.correct) && <button className="secondary-button" onClick={retryWrong}>まちがいを練習</button>}
              <button className="primary-button" onClick={() => setScreen("home")}>ホームへ戻る</button>
            </div>
          </article>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="math-mark" aria-hidden="true"><b>＋</b><i>÷</i></span>
          <span>りんちゃんの算数教室</span>
        </div>
        <div className="top-actions">
          <span className="streak-pill">{progress.streak ? `${progress.streak}日つづいています` : "今日からスタート"}</span>
          <span className="profile-dot" aria-label="りんちゃん">り</span>
        </div>
      </header>

      <section className="dashboard">
        <div className="hero-copy">
          <div className="status-pills">
            <span className="status-grade">▤　小学5年生</span>
            <button className="status-review" onClick={() => start("diagnostic")}>↻　4年生の基礎から復習中</button>
          </div>
          <h1>できるところから、ひとつずつ。</h1>
          <p>苦手なところは、何度でも。できた問題は、次の力へ。</p>
        </div>
        <button className={`start-button ${todayDone ? "completed" : ""}`} onClick={() => start("today")}>
          <span>
            <small>{todayDone ? "きょうの10問は完了しています" : "5年生6問・文章問題3問・4年生1問"}</small>
            {todayDone ? "花丸！ きょうはできた" : "きょうの10問をはじめる"}
          </span>
          <b className={todayDone ? "hanamaru-mark" : ""} aria-hidden="true">{todayDone ? "💮" : "›"}</b>
        </button>

        <div className="study-grid">
          <button className="study-card" onClick={() => start("grade4")}>
            <div className="study-heading"><AppIcon kind="review"/><div><h2>4年生の復習</h2><p>基礎をしっかり固める</p></div></div>
            <div className="card-divider" />
            <div className="progress-copy"><span>8つの単元から出題</span><strong>{grade4Progress}%</strong></div>
            <div className="progress-track blue"><span style={{ width: `${grade4Progress}%` }} /></div>
          </button>

          <button className="study-card" onClick={() => start("grade5")}>
            <div className="study-heading"><AppIcon kind="learn"/><div><h2>5年生の学習</h2><p>新しい単元にチャレンジ</p></div></div>
            <div className="card-divider" />
            <div className="progress-copy"><span>9つの単元から出題</span><strong>{grade5Progress}%</strong></div>
            <div className="progress-track green"><span style={{ width: `${grade5Progress}%` }} /></div>
          </button>

          <button className="study-card" onClick={() => start("story")}>
            <div className="study-heading"><AppIcon kind="story"/><div><h2>文章問題</h2><p>考える力をのばす</p></div></div>
            <div className="card-divider" />
            <div className="progress-copy"><span>5年生を中心に出題</span><strong>{storyProgress}%</strong></div>
            <div className="progress-track purple"><span style={{ width: `${storyProgress}%` }} /></div>
          </button>
        </div>

        <button className="written-practice-card" onClick={() => start("written")}>
          <span className="written-practice-icon" aria-hidden="true">✎</span>
          <span><strong>筆算のやり方を練習する</strong><small>5年生の小数のかけ算・わり算を中心に、4年生の筆算も復習</small></span>
          <b aria-hidden="true">›</b>
        </button>

        <button className="volume-practice-card" onClick={() => start("volume")}>
          <span className="volume-practice-icon" aria-hidden="true">▱</span>
          <span><strong>体積を図で練習する</strong><small>1段分から考える直方体・立方体と、体積から高さを求める問題を10問</small></span>
          <b aria-hidden="true">›</b>
        </button>

        <button className="average-practice-card" onClick={() => start("average")}>
          <span className="average-practice-icon" aria-hidden="true">均</span>
          <span><strong>平均を順番に練習する</strong><small>全部の合計・個数・合計÷個数から、わからない数を求める問題まで10問</small></span>
        </button>

        <button className="number-practice-card" onClick={() => start("numberSense")}>
          <span className="number-practice-icon" aria-hidden="true">0.1</span>
          <span><strong>整数と小数のしくみを練習する</strong><small>位の表、10倍・100倍、10分の1・100分の1を図で確かめる10問</small></span>
          <b aria-hidden="true">›</b>
        </button>

        <button className="long-division-practice-card" onClick={() => start("longDivide")}>
          <span className="long-division-practice-icon" aria-hidden="true">÷</span>
          <span><strong>3桁÷2桁の筆算を特訓する</strong><small>「どこから見る？」から、たてる・かける・ひく・おろすまで10問練習</small></span>
          <b aria-hidden="true">›</b>
        </button>

        <section className="daily-record-card" aria-labelledby="daily-record-title">
          <div className="daily-record-heading">
            <div><span>毎日の積み重ね</span><h2 id="daily-record-title">きょうの記録 <small>{formatDayLabel(today)}</small></h2></div>
            <span className={`saved-on-device sync-${syncStatus}`}>
              {syncStatus === "saved" ? "記録を安全に保存済み" : syncStatus === "offline" ? "iPhoneに一時保存中" : "記録を保存中…"}
            </span>
          </div>
          <div className="daily-record-stats">
            <div><span className="daily-stat-icon time-icon" aria-hidden="true">◷</span><p>勉強した時間</p><strong>{todayStats.timeUnknown ? "未確認" : formatStudyTime(todayStats.seconds)}</strong></div>
            <div><span className="daily-stat-icon question-icon" aria-hidden="true">▤</span><p>解いた問題</p><strong>{todayStats.questions}<small>問</small></strong></div>
            <div><span className="daily-stat-icon correct-icon" aria-hidden="true">○</span><p>正解した問題</p><strong>{todayStats.correctUnknown ? "未確認" : <>{todayStats.correct}<small>問</small></>}</strong></div>
          </div>
          <details className="daily-history">
            <summary>直近7日間の記録を見る</summary>
            <div className="daily-history-list">
              {dailyHistory.map((day, i) => (
                <div key={day.key} className={i === 0 ? "today-row" : ""}>
                  <strong className="history-day">
                    <span>{formatDayLabel(day.key)}{i === 0 && <small>きょう</small>}</span>
                    {day.dailyGoalCompleted && <span className="history-hanamaru" aria-label="きょうの10問完了">💮</span>}
                  </strong>
                  <span>⏱ {day.timeUnknown ? "未確認" : formatStudyTime(day.seconds)}</span>
                  <span>解いた問題 {day.questions}問</span>
                  <span>正解 {day.correctUnknown ? "未確認" : `${day.correct}問`}</span>
                </div>
              ))}
            </div>
          </details>
        </section>

        <div className="summary-card">
          <div className="summary-item">
            <span className="summary-icon blue-icon" aria-hidden="true">↗</span>
            <div><p>今週の進み</p><strong>{weeklyTotal}<small>問</small></strong></div>
          </div>
          <div className="summary-separator" />
          <div className="summary-item">
            <span className="summary-icon purple-icon" aria-hidden="true">◎</span>
            <div><p>これまでの正答率</p><strong>{accuracy}<small>%</small></strong></div>
          </div>
          <div className="study-illustration" aria-hidden="true">
            <span className="book-one" />
            <span className="book-two" />
            <span className="pencil" />
            <span className="plant"><i/><i/><i/></span>
          </div>
        </div>

        <button className="diagnostic-link" onClick={() => start("diagnostic")}>
          週に一度、4年生の「卒業チェック」をする <span>→</span>
        </button>
      </section>
    </main>
  );
}
