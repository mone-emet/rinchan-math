type LearningQuestion = {
  grade: 4 | 5;
  unit: string;
  prompt: string;
  answer: number;
  answerText: string;
  explanation: string;
  hint: string;
  volume?: {
    kind: "rectangular" | "cube" | "missingHeight";
    length: number;
    width: number;
    height: number;
    unit: "cm" | "m";
    volume: number;
  };
  numberSense?: {
    kind: "scale" | "compose" | "place";
    source?: number;
    direction?: "times" | "divide";
    steps?: number;
    parts?: Array<{ place: number; count: number }>;
    targetPlace?: number;
  };
  fractionCommon?: {
    operator: "+" | "−";
    leftNumerator: number;
    leftDenominator: number;
    rightNumerator: number;
    rightDenominator: number;
    commonDenominator: number;
    leftConvertedNumerator: number;
    rightConvertedNumerator: number;
  };
  averageData?: {
    kind: "equalize" | "missing";
    values: number[];
    count: number;
    total: number;
    average: number;
    unit?: string;
    missingValue?: number;
  };
};

type VisualProps = {
  question: LearningQuestion;
  reveal?: boolean;
};

const gcd = (a: number, b: number): number => b === 0 ? Math.abs(a) : gcd(b, a % b);

function numbersIn(text: string) {
  return (text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((value) => Number(value.replace(/,/g, "")));
}

function fractionsIn(text: string) {
  return [...text.matchAll(/(\d+)\/(\d+)/g)].map((match) => ({ numerator: Number(match[1]), denominator: Number(match[2]) }));
}

function operatorFor(question: LearningQuestion) {
  if (question.prompt.includes("+") || question.prompt.includes("＋")) return "+";
  if (question.prompt.includes("−") || question.prompt.includes("残り")) return "−";
  if (question.prompt.includes("×")) return "×";
  if (question.prompt.includes("÷") || question.prompt.includes("分け")) return "÷";
  if (question.unit.includes("かけ算") || question.unit.includes("割合") || question.unit.includes("速さ")) return "×";
  if (question.unit.includes("わり算") || question.unit.includes("平均")) return "÷";
  if (question.unit.includes("ひき算")) return "−";
  return "+";
}

function FractionBar({ numerator, denominator, color, label }: { numerator: number; denominator: number; color: "blue" | "purple" | "green"; label: string }) {
  const rows = Math.max(1, Math.ceil(numerator / denominator));
  return (
    <div className="fraction-example">
      <span className="visual-label">{label}</span>
      <div className="fraction-multi">
        {Array.from({ length: rows }, (_, row) => {
          const filled = Math.max(0, Math.min(denominator, numerator - row * denominator));
          return (
            <div className="fraction-track" style={{ gridTemplateColumns: `repeat(${denominator}, 1fr)` }} key={row}>
              {Array.from({ length: denominator }, (__, index) => (
                <span className={index < filled ? `filled ${color}` : ""} key={index} />
              ))}
            </div>
          );
        })}
      </div>
      <strong>{numerator}/{denominator}</strong>
    </div>
  );
}

function FractionVisual({ question, reveal }: VisualProps) {
  const common = question.fractionCommon;
  if (common) {
    const leftMultiples = Array.from({ length: common.commonDenominator / common.leftDenominator }, (_, index) => common.leftDenominator * (index + 1));
    const rightMultiples = Array.from({ length: common.commonDenominator / common.rightDenominator }, (_, index) => common.rightDenominator * (index + 1));
    const leftMultiplier = common.commonDenominator / common.leftDenominator;
    const rightMultiplier = common.commonDenominator / common.rightDenominator;
    return (
      <div className="learning-visual common-denominator-visual" role="img" aria-label="二つの分母の倍数を並べて通分する図">
        <span className="visual-label">両方に出てくる倍数を見つけよう</span>
        <div className="common-multiples">
          <div className="flow-card blue-card"><span>{common.leftDenominator} の倍数</span><strong>{leftMultiples.join("・")}</strong></div>
          <div className="flow-card purple-card"><span>{common.rightDenominator} の倍数</span><strong>{rightMultiples.join("・")}</strong></div>
        </div>
        <div className="common-found"><span>両方にある数</span><strong>{common.commonDenominator}</strong><small>これを共通の分母にする</small></div>
        <div className="fraction-conversion-grid">
          <div><span>分母を {leftMultiplier} 倍</span><strong>{common.leftNumerator}/{common.leftDenominator} ＝ {reveal ? common.leftConvertedNumerator : "□"}/{common.commonDenominator}</strong><small>分子も {leftMultiplier} 倍</small></div>
          <div><span>分母を {rightMultiplier} 倍</span><strong>{common.rightNumerator}/{common.rightDenominator} ＝ {reveal ? common.rightConvertedNumerator : "□"}/{common.commonDenominator}</strong><small>分子も {rightMultiplier} 倍</small></div>
        </div>
        <div className={`visual-answer-line ${reveal ? "revealed" : ""}`}>
          <span>通分してから分子を {common.operator === "+" ? "たす" : "ひく"}</span>
          <strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong>
        </div>
      </div>
    );
  }
  const fractions = fractionsIn(question.prompt);
  if (fractions.length === 1 && question.prompt.includes("最大公約数")) {
    const [fraction] = fractions;
    const numeratorDivisors = Array.from({ length: fraction.numerator }, (_, index) => index + 1).filter((value) => fraction.numerator % value === 0);
    const denominatorDivisors = Array.from({ length: fraction.denominator }, (_, index) => index + 1).filter((value) => fraction.denominator % value === 0);
    const greatestCommonDivisor = gcd(fraction.numerator, fraction.denominator);
    return (
      <div className="learning-visual reduction-visual" role="img" aria-label="分子と分母の約数から最大公約数を見つけて約分する図">
        <span className="visual-label">分子と分母の約数をくらべよう</span>
        <div className="reduction-divisors">
          <div className="flow-card blue-card"><span>分子 {fraction.numerator} の約数</span><strong>{numeratorDivisors.join("・")}</strong></div>
          <div className="flow-card purple-card"><span>分母 {fraction.denominator} の約数</span><strong>{denominatorDivisors.join("・")}</strong></div>
        </div>
        <div className="reduction-gcd"><span>両方にある、いちばん大きい数</span><strong>最大公約数 {greatestCommonDivisor}</strong></div>
        <div className={`visual-answer-line ${reveal ? "revealed" : ""}`}>
          <span>分子と分母をどちらも {greatestCommonDivisor} で割る</span>
          <strong>{reveal ? `${fraction.numerator}÷${greatestCommonDivisor} / ${fraction.denominator}÷${greatestCommonDivisor} ＝ ${question.answerText}` : "＝ ？"}</strong>
        </div>
      </div>
    );
  }
  if (fractions.length < 2) return <FlowVisual question={question} reveal={reveal} />;
  const [first, second] = fractions;
  const sameDenominator = first.denominator === second.denominator;
  if (!sameDenominator) return <FlowVisual question={question} reveal={reveal} />;

  return (
    <div className="learning-visual fraction-visual" role="img" aria-label="分数を同じ大きさのマスで表した図">
      <div className="fraction-pair">
        <FractionBar numerator={first.numerator} denominator={first.denominator} color="blue" label="はじめの分数" />
        <span className="visual-operator">{operatorFor(question)}</span>
        <FractionBar numerator={second.numerator} denominator={second.denominator} color="purple" label="たす分数" />
      </div>
      <div className={`visual-answer-line ${reveal ? "revealed" : ""}`}>
        <span>色のついたマスを合わせる</span>
        <strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong>
      </div>
    </div>
  );
}

function ColumnVisual({ question, reveal }: VisualProps) {
  const values = numbersIn(question.prompt);
  const [first = 0, second = 0] = values;
  const operator = operatorFor(question);
  return (
    <div className="learning-visual column-visual" role="img" aria-label="位をそろえた筆算の図">
      <span className="visual-label">同じ位をたてにそろえる</span>
      <div className="column-sum">
        <span>{first.toLocaleString()}</span>
        <span><b>{operator}</b>{second.toLocaleString()}</span>
        <span className="column-rule" />
        <strong>{reveal ? question.answerText : "?"}</strong>
      </div>
      {(question.unit.includes("小数") || question.prompt.includes(".")) && <p>小数点も、たてに一直線にそろえよう</p>}
    </div>
  );
}

function PlaceValueVisual({ question, reveal }: VisualProps) {
  const [value = 0] = numbersIn(question.prompt);
  const digits = String(Math.trunc(value)).split("").reverse();
  const labels = ["一", "十", "百", "千", "万", "十万", "百万", "千万"];
  return (
    <div className="learning-visual place-visual" role="img" aria-label="数の位を右から並べた表">
      <span className="visual-label">右から位を数える</span>
      <div className="place-grid">
        {labels.slice(0, Math.max(4, digits.length)).reverse().map((label, index, shown) => {
          const digitIndex = shown.length - index - 1;
          const isTarget = label === "千";
          return <div className={isTarget ? "target-place" : ""} key={label}><span>{label}</span><strong>{digits[digitIndex] ?? "0"}</strong></div>;
        })}
      </div>
      <p>{reveal ? `千の位は ${Math.floor(value / 1000) % 10}` : "色のついた「千」の列を見よう"}</p>
    </div>
  );
}

function GroupVisual({ question, reveal }: VisualProps) {
  const values = numbersIn(question.prompt);
  const operator = operatorFor(question);
  const [first = 0, second = 0] = values;
  const isDivision = operator === "÷";
  const left = isDivision ? `${first} を全部` : `1つ分 ${first}`;
  const middle = isDivision ? `${second} こに同じ数ずつ` : `${second} こ分`;
  return (
    <div className="learning-visual group-visual" role="img" aria-label="同じ数のまとまりを表した図">
      <div className="flow-card blue-card"><span>{left}</span><i>● ● ●</i></div>
      <span className="flow-arrow">→</span>
      <div className="flow-card purple-card"><span>{middle}</span><i>● ● ●</i></div>
      <span className="flow-arrow">→</span>
      <div className="flow-card answer-card"><span>{isDivision ? "1つ分" : "全部"}</span><strong>{reveal ? question.answerText : "?"}</strong></div>
    </div>
  );
}

function AngleVisual({ question, reveal }: VisualProps) {
  const [total = 180, known = 90] = numbersIn(question.prompt);
  const fullCircle = total === 360;
  return (
    <div className="learning-visual angle-visual" role="img" aria-label={`${total}度から${known}度を除いた角度の図`}>
      <svg viewBox="0 0 280 150" aria-hidden="true">
        {fullCircle ? <circle cx="140" cy="76" r="56" className="angle-base" /> : <line x1="35" y1="112" x2="245" y2="112" className="angle-base" />}
        <line x1="140" y1={fullCircle ? "76" : "112"} x2="205" y2="38" className="angle-ray" />
        <path d={fullCircle ? "M 140 28 A 48 48 0 0 1 184 96" : "M 205 112 A 65 65 0 0 0 183 63"} className="angle-known" />
        <text x="188" y="72">{known}°</text>
        <text x="76" y={fullCircle ? "92" : "102"}>{reveal ? `${question.answerText}°` : "?°"}</text>
      </svg>
      <div className="visual-equation"><span>全部 {total}°</span><b>−</b><span>わかる角 {known}°</span><b>＝</b><strong>{reveal ? `${question.answerText}°` : "?°"}</strong></div>
    </div>
  );
}

function AreaVisual({ question, reveal }: VisualProps) {
  const values = numbersIn(question.prompt);
  const isTriangle = question.prompt.includes("三角形");
  const isParallelogram = question.prompt.includes("平行四辺形");
  const [heightOrBase = 1, widthOrHeight = 1] = values;
  const base = isTriangle || isParallelogram ? heightOrBase : widthOrHeight;
  const height = isTriangle || isParallelogram ? widthOrHeight : heightOrBase;
  if (isTriangle || isParallelogram) {
    return (
      <div className="learning-visual shape-visual" role="img" aria-label={`${isTriangle ? "三角形" : "平行四辺形"}の底辺と高さの図`}>
        <svg viewBox="0 0 320 180" aria-hidden="true">
          {isTriangle ? <polygon points="45,145 275,145 190,35" className="shape-fill" /> : <polygon points="70,145 265,145 225,42 30,42" className="shape-fill" />}
          <line x1={isTriangle ? "190" : "225"} y1={isTriangle ? "35" : "42"} x2={isTriangle ? "190" : "225"} y2="145" className="height-line" />
          <text x="145" y="170">底辺 {base}cm</text>
          <text x="200" y="96">高さ {height}cm</text>
        </svg>
        <div className="visual-answer-line"><span>{isTriangle ? "底辺 × 高さ ÷ 2" : "底辺 × 高さ"}</span><strong>{reveal ? `＝ ${question.answerText}cm²` : "＝ ？"}</strong></div>
      </div>
    );
  }
  return (
    <div className="learning-visual rectangle-visual" role="img" aria-label="長方形を同じ大きさの正方形に区切った図">
      <span className="top-dimension">横 {base}</span>
      <div className="rectangle-grid"><span>1段に {base} こ</span><strong>{height} 段</strong></div>
      <span className="side-dimension">たて {height}</span>
      <div className="visual-answer-line"><span>{height} × {base}</span><strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong></div>
    </div>
  );
}

function AverageVisual({ question, reveal }: VisualProps) {
  const data = question.averageData;
  if (data?.kind === "missing") {
    const knownTotal = data.values.reduce((sum, value) => sum + value, 0);
    return (
      <div className="learning-visual average-visual average-missing-visual" role="img" aria-label="平均から全部の合計を求め、わかっている数を引く図">
        <span className="visual-label">平均から、まず全部の合計を出そう</span>
        <div className="average-formula-cards">
          <div><span>平均 × 個数</span><strong>{data.average} × {data.count} = {data.total}{data.unit}</strong></div>
          <div><span>わかっている合計</span><strong>{data.values.join(" + ")} = {knownTotal}{data.unit}</strong></div>
        </div>
        <div className="visual-answer-line"><span>{data.total} − {knownTotal}</span><strong>{reveal ? `＝ ${data.missingValue}${data.unit}` : "＝ ？"}</strong></div>
      </div>
    );
  }
  const pageValues = [...question.prompt.matchAll(/(\d+)ページ/g)].map((match) => Number(match[1]));
  const values = data?.values ?? (pageValues.length >= 3 ? pageValues : numbersIn(question.prompt)).slice(0, 3);
  const count = data?.count ?? values.length;
  const total = data?.total ?? values.reduce((sum, value) => sum + value, 0);
  const average = data?.average ?? question.answer;
  const max = Math.max(...values, 1);
  return (
    <div className="learning-visual average-visual" role="img" aria-label={`${count}つの量を同じ高さにならした図`}>
      <div className="average-bars">
        {values.map((value, index) => <div className="average-column" key={index}><span style={{ height: `${Math.max(25, (value / max) * 100)}%` }} /><strong>{value}</strong></div>)}
        {reveal && <i className="average-line" style={{ bottom: `${Math.max(25, (average / max) * 100)}%` }}>平均 {average}{data?.unit}</i>}
      </div>
      <div className="average-summary"><span>合計 <strong>{total}{data?.unit}</strong></span><span>個数 <strong>{count}こ</strong></span></div>
      <div className="visual-answer-line"><span>{total} ÷ {count}</span><strong>{reveal ? `＝ ${average}${data?.unit ?? ""}` : "＝ ？"}</strong></div>
    </div>
  );
}

function PercentVisual({ question, reveal }: VisualProps) {
  const [total = 100, percent = 0] = numbersIn(question.prompt);
  return (
    <div className="learning-visual percent-visual" role="img" aria-label={`全体を100パーセントとしたうち${percent}パーセントを示す図`}>
      <div className="percent-labels"><span>全体 {total}（100%）</span><strong>{percent}%</strong></div>
      <div className="percent-track"><span style={{ width: `${Math.min(100, percent)}%` }} /></div>
      <div className="visual-answer-line"><span>{total} × {percent}/100</span><strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong></div>
    </div>
  );
}

function PrismVisual({ question, reveal }: VisualProps) {
  const fallback = numbersIn(question.prompt);
  const data = question.volume;
  const length = data?.length ?? fallback[0] ?? 1;
  const width = data?.width ?? fallback[1] ?? length;
  const height = data?.height ?? fallback[2] ?? length;
  const unit = data?.unit ?? "cm";
  const missingHeight = data?.kind === "missingHeight";
  const baseArea = length * width;
  return (
    <div className="learning-visual prism-visual" role="img" aria-label="直方体を一辺1センチの立方体で満たす図">
      <div className="cube-stack"><span className="cube-front" /><span className="cube-top" /><span className="cube-side" /></div>
      <span className="prism-width">横 {width}{unit}</span>
      <span className="prism-height">たて {length}{unit}</span>
      <span className="prism-depth">高さ {missingHeight && !reveal ? "？" : height}{unit}</span>
      <div className="volume-layer-note">
        <span>底の1段</span>
        <strong>{length} × {width} ＝ {baseArea}こ</strong>
      </div>
      <div className="visual-answer-line">
        <span>{missingHeight ? `${data?.volume ?? baseArea * height} ÷ ${baseArea}` : `${baseArea} × ${height}`}</span>
        <strong>{reveal ? `＝ ${question.answerText}${question.answerText ? unit : ""}${missingHeight ? "" : "³"}` : "＝ ？"}</strong>
      </div>
    </div>
  );
}

function placeName(place: number) {
  if (place === 1000) return "千";
  if (place === 100) return "百";
  if (place === 10) return "十";
  if (place === 1) return "一";
  if (place === 0.1) return "0.1";
  if (place === 0.01) return "0.01";
  return "0.001";
}

function NumberSenseVisual({ question, reveal }: VisualProps) {
  const data = question.numberSense;
  if (!data) return <FlowVisual question={question} reveal={reveal} />;

  if (data.kind === "scale") {
    const source = data.source ?? 0;
    const steps = data.steps ?? 1;
    const direction = data.direction ?? "times";
    return (
      <div className="learning-visual number-sense-visual" role="img" aria-label="小数点を動かして10倍や10分の1を考える図">
        <div className="flow-visual">
          <div className="flow-card blue-card"><span>もとの数</span><strong>{source}</strong></div>
          <span className="flow-arrow">→</span>
          <div className="flow-card purple-card"><span>小数点を{direction === "times" ? "右" : "左"}へ</span><strong>{steps}けた</strong></div>
          <span className="flow-arrow">→</span>
          <div className="flow-card answer-card"><span>答え</span><strong>{reveal ? question.answerText : "?"}</strong></div>
        </div>
        <p className="number-sense-note">空いた位には「0」を入れます</p>
      </div>
    );
  }

  if (data.kind === "compose") {
    const parts = data.parts ?? [];
    return (
      <div className="learning-visual number-sense-visual" role="img" aria-label="整数と小数を位ごとに組み立てる図">
        <span className="visual-label">位の大きい順に並べる</span>
        <div className="compose-place-grid">
          {parts.map((part) => (
            <div key={part.place}>
              <span>{placeName(part.place)}の位</span>
              <strong>{part.count}</strong>
            </div>
          ))}
        </div>
        <div className="visual-answer-line"><span>小数点は「一の位」の右</span><strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong></div>
      </div>
    );
  }

  const source = data.source ?? 0;
  const target = data.targetPlace ?? 0.1;
  const places = [100, 10, 1, 0.1, 0.01, 0.001];
  return (
    <div className="learning-visual number-sense-visual" role="img" aria-label={`${source}を位ごとに分けた表`}>
      <span className="visual-label">{source} を位の表へ入れる</span>
      <div className="compose-place-grid place-reading-grid">
        {places.map((place) => {
          const digit = Math.floor(source / place + 1e-7) % 10;
          return (
            <div className={place === target ? "target-number-place" : ""} key={place}>
              <span>{placeName(place)}</span>
              <strong>{digit}</strong>
            </div>
          );
        })}
      </div>
      <div className="visual-answer-line"><span>色のついた位を見る</span><strong>{reveal ? `＝ ${question.answerText}` : "＝ ？"}</strong></div>
    </div>
  );
}

function NumberLineVisual({ question, reveal }: VisualProps) {
  const values = numbersIn(question.prompt);
  if (question.prompt.includes("約数")) {
    const [whole = 1] = values;
    return (
      <div className="learning-visual factor-visual" role="img" aria-label="あまりなく分けられる約数の図">
        <div className="flow-card blue-card"><span>もとの数</span><strong>{whole}</strong></div>
        <span className="visual-operator">÷</span>
        <div className="flow-card purple-card"><span>約数</span><strong>{reveal ? question.answerText : "?"}</strong></div>
        <span className="visual-operator">＝</span>
        <div className="flow-card answer-card"><span>あまり 0</span><strong>{reveal ? whole / question.answer : "整数"}</strong></div>
      </div>
    );
  }
  const step = values[0] || 1;
  const target = values[1] || step * 5;
  const points = Array.from({ length: 5 }, (_, index) => Math.max(0, target - step * (4 - index)));
  return (
    <div className="learning-visual number-line-visual" role="img" aria-label={`${step}ずつ増える数直線`}>
      <span className="visual-label">{step} ずつ進む</span>
      <div className="number-line">
        {points.map((point, index) => <div key={`${point}-${index}`}><i /><strong>{index === points.length - 2 && !reveal ? "?" : point}</strong></div>)}
      </div>
    </div>
  );
}

function FlowVisual({ question, reveal }: VisualProps) {
  const values = numbersIn(question.prompt);
  const operator = operatorFor(question);
  const first = values[0] ?? 0;
  const second = values[1] ?? 0;
  return (
    <div className="learning-visual flow-visual" role="img" aria-label="問題の数と計算のつながりを示す図">
      <div className="flow-card blue-card"><span>もとになる数</span><strong>{first}</strong></div>
      <span className="visual-operator">{operator}</span>
      <div className="flow-card purple-card"><span>くらべる・分ける数</span><strong>{second}</strong></div>
      <span className="visual-operator">＝</span>
      <div className="flow-card answer-card"><span>求める数</span><strong>{reveal ? question.answerText : "?"}</strong></div>
    </div>
  );
}

export function LearningVisual({ question, reveal = false }: VisualProps) {
  const unit = question.unit;
  if (unit.includes("分数")) return <FractionVisual question={question} reveal={reveal} />;
  if (unit === "大きな数" && question.prompt.includes("位の数字")) return <PlaceValueVisual question={question} reveal={reveal} />;
  if (unit === "大きな数") return <ColumnVisual question={question} reveal={reveal} />;
  if (unit.includes("面積")) return <AreaVisual question={question} reveal={reveal} />;
  if (unit === "角度") return <AngleVisual question={question} reveal={reveal} />;
  if (unit.includes("体積")) return <PrismVisual question={question} reveal={reveal} />;
  if (unit.includes("平均")) return <AverageVisual question={question} reveal={reveal} />;
  if (unit.includes("割合")) return <PercentVisual question={question} reveal={reveal} />;
  if (unit === "整数の性質") return <NumberLineVisual question={question} reveal={reveal} />;
  if (unit === "整数と小数") return <NumberSenseVisual question={question} reveal={reveal} />;
  if (unit.includes("かけ算") || unit.includes("わり算")) return <GroupVisual question={question} reveal={reveal} />;
  if (unit === "たし算・ひき算" || unit.includes("小数")) return <ColumnVisual question={question} reveal={reveal} />;
  return <FlowVisual question={question} reveal={reveal} />;
}

export function hintSteps(question: LearningQuestion) {
  const unit = question.unit;
  if (question.fractionCommon) return [`${question.fractionCommon.leftDenominator} の倍数と ${question.fractionCommon.rightDenominator} の倍数を順に並べ、両方に出てくる数を共通の分母にします。`, "分母にかけた数と、まったく同じ数を分子にもかけて、二つの分数の大きさを変えずにそろえます。", `分母がそろったら分母はそのまま、分子だけを${question.fractionCommon.operator === "+" ? "たし" : "ひき"}、最後に約分できるか確かめます。`];
  if (unit.includes("分数") && question.prompt.includes("最大公約数")) return ["分子の約数を、小さい順に並べます。", "分母の約数も並べ、両方にある公約数を探します。", "いちばん大きい公約数（最大公約数）で、分子と分母を同じように割ります。"];
  if (unit.includes("分数")) return ["1を、分母の数だけ同じ大きさに分けた帯を見ます。", "たす前に、マス1この大きさ（分母）が同じか確かめます。", "同じ大きさのマスになったら、色のついたマス（分子）を合わせます。"];
  if (unit.includes("面積")) return ["図の『底辺（横）』と『高さ（たて）』を見つけます。", question.prompt.includes("三角形") ? "同じ三角形を2つ合わせると、平行四辺形になります。" : "1段に並ぶ1cm²の正方形の数を考えます。", question.hint];
  if (unit === "3桁÷2桁の筆算") return ["左から見て、わる数が1こ以上入るところまで数字をいっしょに見ます。", "入る回数を上に立て、わる数をかけた答えを真下に書いてひきます。", "次の数字をおろし、また『たてる→かける→ひく→おろす』をくり返します。"];
  if (unit.includes("わり算")) return ["全部でいくつあるかを、左のカードで確かめます。", "何こに分けるか、または1組がいくつかを確かめます。", "同じ数ずつになるように分けて、1つ分を求めます。"];
  if (unit.includes("かけ算")) return ["『1つ分』の数を見つけます。", "それが『いくつ分』あるかを見つけます。", "1つ分 × いくつ分、の式にします。"];
  if (unit === "大きな数") return ["数を位の表に入れます。", question.prompt.includes("位の数字") ? "右から一、十、百、千と数えます。" : "同じ位どうしをたてにそろえます。", question.prompt.includes("位の数字") ? "色のついた列にある数字を答えます。" : "一の位から順に計算します。"];
  if (unit === "整数と小数") {
    if (question.numberSense?.kind === "compose") return ["千・百・十・一・0.1・0.01の位を順に並べます。", "それぞれの位に、問題に書かれた個数を入れます。", "一の位と0.1の位の間に小数点を置きます。"];
    if (question.numberSense?.kind === "place") return ["小数点の左は一の位です。", "小数点の右へ、小数第一位・第二位・第三位と数えます。", "求める位の列にある数字を答えます。"];
    return [question.numberSense?.direction === "times" ? "10倍するたびに、小数点を右へ1けた動かします。" : "10分の1にするたびに、小数点を左へ1けた動かします。", "動かす回数は、10なら1回、100なら2回、1000なら3回です。", "数字がない位には0を入れます。"];
  }
  if (unit === "たし算・ひき算" || unit.includes("小数")) return ["2つの数を、同じ位どうしが上下に並ぶように書きます。", "小数があるときは、小数点をたてにそろえます。", question.hint];
  if (unit === "角度") return ["図全体の角度を確かめます。", "全体から、わかっている角度を取りのぞきます。", "残った部分が『もう一つの角』です。"];
  if (unit.includes("平均")) {
    if (question.averageData?.kind === "missing") return ["平均に個数をかけて、全部の合計を求めます。", "わかっている数だけをたして、わかっている分の合計を求めます。", "全部の合計から、わかっている分をひくと、わからない数が出ます。"];
    const count = question.averageData?.count ?? 3;
    return [`${count}つの量を、いったん全部集めて合計を出します。`, `平均にする数が${count}こあることを確かめます。`, `全部の合計 ÷ ${count}、で1こ分の平均を求めます。`];
  }
  if (unit.includes("割合")) return ["全体を100%として、横長の帯で見ます。", "求めたい%の部分だけに色をつけます。", "もとの数 × 割合（% ÷ 100）で求めます。"];
  if (unit.includes("体積")) {
    if (question.volume?.kind === "missingHeight") return ["たてと横をかけて、底の1段分を求めます。", "体積全体を1段分でわると、何段重なっているかがわかります。", "その段の数が高さです。"];
    if (question.volume?.kind === "cube") return ["立方体は、たて・横・高さがすべて同じ長さです。", "まず、たて×横で底の1段分を求めます。", "1段分に高さをかけて、全部の体積を求めます。"];
    return ["たてと横をかけて、1段分の立方体の数を考えます。", "同じ段が、高さの数だけ重なります。", "たて × 横 × 高さ、で全部の数を求めます。"];
  }
  if (unit === "整数の性質") return ["同じ数ずつ進む数直線を見ます。", "倍数ならその数ずつ足し、約数ならわり切れる組を探します。", question.hint];
  return ["問題に出てくる数を、図のカードへ入れます。", "『全部』『1つ分』『いくつ分』のどれを求めるか確かめます。", question.hint];
}

export function whyText(question: LearningQuestion) {
  const unit = question.unit;
  if (question.fractionCommon) return "分母がちがう分数は、1こ分の大きさがちがうため、そのまま分子を足したり引いたりできません。分子と分母へ同じ数をかけて分数の大きさを保ったまま分母をそろえると、同じ大きさの部分どうしとして計算できます。";
  if (unit.includes("分数") && question.prompt.includes("最大公約数")) return "分子と分母を同じ数で割っても、分数の大きさは変わりません。最大公約数で割ると、一度でこれ以上約分できない形になります。";
  if (unit.includes("分数")) return "分母は『1を何こに分けたか』です。分母が同じなら1こ分の大きさも同じなので、分子だけを合わせられます。";
  if (unit.includes("面積")) return question.prompt.includes("三角形") ? "同じ三角形を2つ合わせると底辺×高さの平行四辺形になるため、最後に2でわります。" : "面積は、中に1cm²の正方形がいくつ入るかです。1段の数×段の数で全部を数えられます。";
  if (unit === "3桁÷2桁の筆算") return "左から順に、わる数が何こ入るかを1けたずつ決めています。かけてひくとまだ分けていない残りがわかり、次の数字をおろして続けられます。";
  if (unit.includes("わり算")) return "わり算は、全部を同じ数ずつ分けたときの『1つ分』や『何こ分』を求める計算です。";
  if (unit.includes("かけ算")) return "かけ算は、同じ数のまとまりがいくつもあるとき、たし算をまとめて表す計算です。";
  if (unit === "大きな数" || unit === "たし算・ひき算") return "同じ位は同じ大きさを表します。位をそろえると、一・十・百・千を混ぜずに計算できます。";
  if (unit === "整数と小数") {
    if (question.numberSense?.kind === "compose" || question.numberSense?.kind === "place") return "整数も小数も、数字の場所によって大きさが決まります。小数点を境に、左へ行くと10倍、右へ行くと10分の1になります。";
    return "10倍や10分の1にすると数字そのものではなく位が移ります。そのため、小数点の位置を動かして表せます。";
  }
  if (unit.includes("小数")) return "小数点をそろえるのは、1の位・0.1の位・0.01の位を同じ大きさどうしで計算するためです。";
  if (unit === "角度") return "全体の角度は、分けた2つの角を合わせたものです。だから全体からわかる角をひくと、残りが求める角になります。";
  if (unit.includes("平均")) return question.averageData?.kind === "missing" ? "平均は1こ分の量です。平均に個数をかけると全部の合計へ戻せるので、そこからわかっている分を引けば、足りない1こが求められます。" : "平均は、ちがう量を全部集めてから同じ量に分け直したときの、1こ分です。だから、合計を個数でわります。";
  if (unit.includes("割合")) return "割合は、全体を100と見たときにどれくらいの部分かを表します。%を100でわると計算に使える数になります。";
  if (unit.includes("体積")) {
    if (question.volume?.kind === "missingHeight") return "体積は「1段分×段の数」です。だから、全部の体積を1段分でわると、段の数である高さがわかります。";
    return "体積は、1cm³の立方体がいくつ入るかです。1段分の数に段の数をかけると全部を数えられます。";
  }
  if (unit === "整数の性質") return "倍数は同じ数を何回か足した数、約数はその数をあまりなく分けられる数です。";
  return "文章問題では、数だけでなく『全部』『1つ分』『いくつ分』の関係を図にすると、使う計算が見えてきます。";
}
