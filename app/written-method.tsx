type WrittenQuestion = {
  unit: string;
  prompt: string;
  answer: number;
  answerText: string;
  remainder?: number;
};

type MethodKind = "add" | "subtract" | "multiply" | "divide";

type MethodInfo = {
  kind: MethodKind;
  rawA: string;
  rawB: string;
  decimalMode: boolean;
};

function rawNumbers(text: string) {
  return (text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((value) => value.replace(/,/g, ""));
}

function decimalPlaces(value: string) {
  return value.includes(".") ? value.split(".")[1].length : 0;
}

function methodInfo(question: WrittenQuestion): MethodInfo | null {
  const values = rawNumbers(question.prompt);
  if (values.length < 2) return null;
  const [rawA, rawB] = values;
  if (question.unit === "たし算・ひき算" || question.unit === "小数") {
    return { kind: question.prompt.includes("−") ? "subtract" : "add", rawA, rawB, decimalMode: question.unit === "小数" };
  }
  if (question.unit === "大きな数" && question.prompt.includes("たす")) return { kind: "add", rawA, rawB, decimalMode: false };
  if (question.unit === "かけ算") return { kind: "multiply", rawA, rawB, decimalMode: false };
  if (question.unit === "わり算" || question.unit === "3桁÷2桁の筆算") return { kind: "divide", rawA, rawB, decimalMode: false };
  if (question.unit === "小数のかけ算") return { kind: "multiply", rawA, rawB, decimalMode: true };
  if (question.unit === "小数のわり算") return { kind: "divide", rawA, rawB, decimalMode: true };
  return null;
}

export function hasWrittenMethod(question: WrittenQuestion) {
  return methodInfo(question) !== null;
}

const wholePlaces = ["一の位", "十の位", "百の位", "千の位", "一万の位", "十万の位", "百万の位"];

function placeName(positionFromRight: number, decimals: number) {
  if (positionFromRight < decimals) return `小数第${decimals - positionFromRight}位`;
  return wholePlaces[positionFromRight - decimals] ?? `右から${positionFromRight + 1}けた目`;
}

function fixedValue(raw: string, decimals: number) {
  return Number(raw).toFixed(decimals);
}

function stackText(a: string, b: string, operator: string, result: string, reveal: boolean) {
  const width = Math.max(a.length, b.length + 2, result.length) + 2;
  const line = "─".repeat(width);
  const shownResult = reveal ? result : "□".repeat(Math.max(1, result.replace(".", "").length));
  return `${a.padStart(width)}\n${`${operator} ${b}`.padStart(width)}\n${line}\n${shownResult.padStart(width)}`;
}

function AddSubtractMethod({ question, info, reveal }: { question: WrittenQuestion; info: MethodInfo; reveal: boolean }) {
  const decimals = Math.max(decimalPlaces(info.rawA), decimalPlaces(info.rawB));
  const scale = 10 ** decimals;
  const aInt = Math.round(Number(info.rawA) * scale);
  const bInt = Math.round(Number(info.rawB) * scale);
  const aShown = fixedValue(info.rawA, decimals);
  const bShown = fixedValue(info.rawB, decimals);
  const resultShown = decimals ? question.answer.toFixed(decimals).replace(/\.0+$/, "") : String(question.answer);
  const isAdd = info.kind === "add";
  const steps: string[] = [];
  const carryNotes: string[] = [];

  if (isAdd) {
    let carry = 0;
    const width = Math.max(String(aInt).length, String(bInt).length);
    for (let position = 0; position < width; position += 1) {
      const aDigit = Math.floor(aInt / (10 ** position)) % 10;
      const bDigit = Math.floor(bInt / (10 ** position)) % 10;
      const total = aDigit + bDigit + carry;
      const write = total % 10;
      const nextCarry = Math.floor(total / 10);
      const carryPart = carry ? `、くり上がってきた ${carry} もたして` : "";
      steps.push(`${placeName(position, decimals)}：${aDigit} + ${bDigit}${carryPart} = ${total}。${write} をこの位に書${nextCarry ? `き、${nextCarry} を ${placeName(position + 1, decimals)}の上へ小さく書きます` : "きます"}。`);
      if (nextCarry) carryNotes.push(`${placeName(position + 1, decimals)}へ ${nextCarry}`);
      carry = nextCarry;
    }
    if (carry) steps.push(`最後に残ったくり上がり ${carry} を、いちばん左に書きます。`);
  } else {
    const width = Math.max(String(aInt).length, String(bInt).length);
    const top = String(aInt).padStart(width, "0").split("").map(Number);
    const bottom = String(bInt).padStart(width, "0").split("").map(Number);
    for (let index = width - 1; index >= 0; index -= 1) {
      const position = width - 1 - index;
      let borrowText = "";
      if (top[index] < bottom[index]) {
        let lender = index - 1;
        while (lender >= 0 && top[lender] === 0) lender -= 1;
        if (lender >= 0) {
          top[lender] -= 1;
          for (let middle = lender + 1; middle < index; middle += 1) top[middle] = 9;
          top[index] += 10;
          borrowText = lender === index - 1
            ? `左の ${placeName(position + 1, decimals)}から 1 をくり下げると、この位は ${top[index]} になります。`
            : `左の ${placeName(width - 1 - lender, decimals)}から 1 をくり下げ、途中の 0 は 9、この位は ${top[index]} になります。`;
        }
      }
      steps.push(`${placeName(position, decimals)}：${borrowText}${top[index]} − ${bottom[index]} = ${top[index] - bottom[index]}。この位に ${top[index] - bottom[index]} を書きます。`);
    }
  }

  return (
    <div className="written-method">
      <div className="method-title"><span aria-hidden="true">✎</span><strong>{isAdd ? "たし算" : "ひき算"}の筆算</strong></div>
      {decimals > 0 && <p className="method-rule"><b>最初：</b>小数点をたてにそろえ、空いている位は 0 と考えます。</p>}
      <div className="written-stack-wrap">
        {reveal && carryNotes.length > 0 && <small className="carry-note">くり上がり：{carryNotes.join("、")}</small>}
        <pre className="written-stack">{stackText(aShown, bShown, isAdd ? "+" : "−", resultShown, reveal)}</pre>
      </div>
      {reveal ? (
        <ol className="method-steps">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      ) : (
        <div className="method-preview">
          <span className="method-start">①</span>
          <p><strong>{placeName(0, decimals)}から始めます。</strong><br />{isAdd ? "10以上になったら、十のまとまりを左の位へくり上げます。" : "上の数字が小さくてひけないときだけ、左の位から1をくり下げます。"}</p>
        </div>
      )}
    </div>
  );
}

function multiplyDigitSteps(multiplicand: number, digit: number, row: number) {
  const steps: string[] = [];
  let carry = 0;
  const digits = String(multiplicand).split("").reverse().map(Number);
  digits.forEach((value, position) => {
    const total = value * digit + carry;
    const write = total % 10;
    const nextCarry = Math.floor(total / 10);
    steps.push(`${placeName(position, 0)}：${value} × ${digit}${carry ? ` + くり上がり ${carry}` : ""} = ${total}。${write} を書${nextCarry ? `き、${nextCarry} を左へくり上げます` : "きます"}。`);
    carry = nextCarry;
  });
  if (carry) steps.push(`最後に、残ったくり上がり ${carry} を左に書きます。`);
  if (row > 0) steps.unshift(`${digit} はかける数の ${placeName(row, 0)}なので、答えを書き始める位置を ${row} けた左へずらします（右に ${"0".repeat(row)} を置くのと同じです）。`);
  return steps;
}

function multiplicationStackText(a: number, b: number, partials: number[], product: number, reveal: boolean) {
  const shownPartials = partials.map((partial) => reveal ? String(partial) : "□".repeat(String(partial).length));
  const shownProduct = reveal ? String(product) : "□".repeat(String(product).length);
  const width = Math.max(String(a).length, String(b).length + 2, String(product).length) + 2;
  const line = "─".repeat(width);
  const rows = [String(a).padStart(width), `× ${b}`.padStart(width), line];
  if (partials.length > 1) {
    shownPartials.forEach((partial) => rows.push(partial.padStart(width)));
    rows.push(line);
  }
  rows.push(shownProduct.padStart(width));
  return rows.join("\n");
}

function MultiplyMethod({ question, info, reveal }: { question: WrittenQuestion; info: MethodInfo; reveal: boolean }) {
  const decimalsA = decimalPlaces(info.rawA);
  const decimalsB = decimalPlaces(info.rawB);
  const totalDecimals = decimalsA + decimalsB;
  const aInt = Math.round(Number(info.rawA) * (10 ** decimalsA));
  const bInt = Math.round(Number(info.rawB) * (10 ** decimalsB));
  const multiplierDigits = String(bInt).split("").reverse().map(Number);
  const partials = multiplierDigits.map((digit, row) => aInt * digit * (10 ** row));
  const integerProduct = aInt * bInt;
  const result = question.answerText;

  return (
    <div className="written-method">
      <div className="method-title"><span aria-hidden="true">✎</span><strong>かけ算の筆算</strong></div>
      {info.decimalMode && <p className="method-rule"><b>最初：</b>小数点をいったん外し、{aInt} × {bInt} の整数の筆算にします。</p>}
      <div className="written-stack-wrap">
        <pre className="written-stack">{multiplicationStackText(aInt, bInt, partials, integerProduct, reveal)}</pre>
        {partials.length > 1 && <div className="partial-products">{multiplierDigits.map((digit, index) => <span key={index}>{index + 1}段目は、下の数の{placeName(index, 0)}「{digit}」を使う</span>)}</div>}
      </div>
      {reveal ? (
        <>
          {multiplierDigits.map((digit, row) => (
            <div className="method-round" key={row}>
              <strong>{row + 1}段目：かける数の {placeName(row, 0)}「{digit}」をかける</strong>
              <ol className="method-steps compact">{multiplyDigitSteps(aInt, digit, row).map((step, index) => <li key={index}>{step}</li>)}</ol>
            </div>
          ))}
          {partials.length > 1 && <p className="method-rule"><b>最後：</b>部分積を位をそろえてたします。{partials.map((value) => value).join(" + ")} = {integerProduct}。</p>}
          {info.decimalMode && <p className="decimal-return"><b>小数点を戻す：</b>もとの2つの数の小数部分は合わせて {totalDecimals} けた。答えの右から {totalDecimals} けたの位置に小数点を打ち、<strong>{result}</strong> です。</p>}
        </>
      ) : (
        <div className="procedure-guide multiply-guide">
          <strong className="procedure-heading">どこから、どこへ書く？</strong>
          <ol>
            <li><b>右下の一の位「{multiplierDigits[0]}」から始める。</b><span>上の数も右端から左へ、1けたずつかけます。答えの一の位は真下へ、10以上なら十のまとまりを左上へ小さく書きます。</span></li>
            {multiplierDigits.length > 1 && <li><b>次は下の十の位「{multiplierDigits[1]}」。</b><span>十の位をかける段なので、一の位の場所は空けます。答えを<b>1けた左へずらし</b>、十の位の列から書き始めます。</span></li>}
            {multiplierDigits.length > 1 ? (
              <li><b>できた段を、位ごとにたす。</b><span>一の位どうし、十の位どうしが縦に並んでいるか確認し、いちばん右の列から左へたします。空いている場所は 0 と考えます。</span></li>
            ) : (
              <li><b>かける数が1けたなら、段は1つだけ。</b><span>上の数をいちばん左までかけ終えたら、その段が整数として計算した積です。</span></li>
            )}
          </ol>
          {info.decimalMode && <p className="place-note"><b>最後に小数点を戻す：</b>2つの数の小数部分は合わせて {totalDecimals} けたなので、整数の積の右から {totalDecimals} けた目に小数点を打ちます。</p>}
          <p className="place-note">書く位置の合言葉：<b>一の位は一の位の下、十の位は十の位の下。</b></p>
        </div>
      )}
    </div>
  );
}

type DivisionRound = { current: number; quotientDigit: number; product: number; remainder: number; nextDigit?: number; nextCurrent?: number; decimalBefore: boolean };

function trimNumber(value: number, digits = 6) {
  return value.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

function divisionRounds(dividendText: string, divisor: number) {
  const characters = [...dividendText];
  const rounds: DivisionRound[] = [];
  const leadNotes: string[] = [];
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
    const nextDigit = characters.slice(index + 1).find((value) => /\d/.test(value));
    if (!started && current < divisor && nextDigit !== undefined) {
      leadNotes.push(`${current} だけでは ${divisor} でわれないので、次の位もいっしょに見ます。`);
      return;
    }
    started = true;
    const quotientDigit = Math.floor(current / divisor);
    const product = quotientDigit * divisor;
    const remainder = current - product;
    rounds.push({ current, quotientDigit, product, remainder, nextDigit: nextDigit === undefined ? undefined : Number(nextDigit), nextCurrent: nextDigit === undefined ? undefined : remainder * 10 + Number(nextDigit), decimalBefore: decimalPending });
    decimalPending = false;
    current = remainder;
  });
  return { rounds, leadNotes };
}

function maskQuotient(value: string) {
  return [...value].map((character) => /\d/.test(character) ? "□" : character).join("");
}

function divisionStackText(dividendText: string, divisor: number, quotientText: string) {
  const prefix = `${divisor} ) `;
  const quotientRow = `${" ".repeat(prefix.length)}${quotientText.padStart(dividendText.length)}`;
  return `${quotientRow}\n${prefix}${dividendText}`;
}

function DivideMethod({ question, info, reveal }: { question: WrittenQuestion; info: MethodInfo; reveal: boolean }) {
  const divisorDecimals = decimalPlaces(info.rawB);
  const normalize = 10 ** divisorDecimals;
  const dividendText = trimNumber(Number(info.rawA) * normalize);
  const divisor = Math.round(Number(info.rawB) * normalize);
  const quotientText = question.answerText;
  const shownQuotient = reveal ? quotientText : maskQuotient(quotientText);
  const { rounds, leadNotes } = divisionRounds(dividendText, divisor);
  return (
    <div className="written-method">
      <div className="method-title"><span aria-hidden="true">✎</span><strong>わり算の筆算</strong></div>
      {info.decimalMode && <p className="method-rule"><b>最初：</b>わる数を整数にするため、わられる数も同じように {normalize} 倍します。{info.rawA} ÷ {info.rawB} → {dividendText} ÷ {divisor}。</p>}
      <div className="division-cycle" aria-label="わり算の筆算の順番"><span>① たてる</span><span>② かける</span><span>③ ひく</span><span>④ おろす</span></div>
      <div className="division-stack-wrap">
        <pre className="division-stack" aria-label={`${dividendText} わる ${divisor} の筆算`}>{divisionStackText(dividendText, divisor, shownQuotient)}</pre>
      </div>
      {info.decimalMode && dividendText.includes(".") && <p className="decimal-place-rule"><b>小数点の位置：</b>商の小数点は、移したあとの <strong>{dividendText}</strong> の小数点の<b>真上</b>です。</p>}
      {reveal ? (
        <>
          {leadNotes.map((note, index) => <p className="method-rule" key={index}>{note}</p>)}
          {rounds.map((round, index) => (
            <div className="division-round" key={index}>
              <strong>第 {index + 1} 段</strong>
              {round.decimalBefore && <p><b>小数点：</b>わられる数の小数点まで来たので、商にもその真上へ小数点を打ちます。</p>}
              <p><b>たてる：</b>{round.current} の中に {divisor} は {round.quotientDigit} 回。{round.current} のいちばん右にある数字の上へ、商の {round.quotientDigit} を立てます。</p>
              <p><b>かける：</b>{divisor} × {round.quotientDigit} = {round.product}。{round.current} と右端をそろえて真下に書きます。</p>
              <p><b>ひく：</b>{round.current} − {round.product} = {round.remainder}。</p>
              <p><b>おろす：</b>{round.nextDigit === undefined ? "おろす数字がないので終わり。" : `次の ${round.nextDigit} をおろして ${round.nextCurrent}。`}</p>
            </div>
          ))}
          {question.remainder !== undefined && <p className="method-rule"><b>最後：</b>もうおろす数字がなく、残った {question.remainder} は {divisor} より小さいので、答えは <strong>{question.answer}あまり{question.remainder}</strong> です。</p>}
        </>
      ) : (
        <div className="procedure-guide divide-guide">
          <strong className="procedure-heading">左から見て、4つの動きをくり返す</strong>
          {leadNotes.map((note, index) => <p className="start-place-note" key={index}><b>最初に見る場所：</b>{note}</p>)}
          {rounds[0] && <p className="start-place-note"><b>最初の商を書く場所：</b>{rounds[0].current} の中に {divisor} が何回入るか考え、その回数を<b>いま見ているいちばん右の数字の上</b>に書きます。</p>}
          {info.decimalMode && dividendText.includes(".") && <p className="start-place-note"><b>小数点が来たら：</b>商の小数点を、移したあとの {dividendText} の小数点の真上へ書きます。</p>}
          <ol>
            <li><b>たてる</b><span>左から見て、{divisor} が何回入るかを商に書きます。大きすぎてはいけません。</span></li>
            <li><b>かける</b><span>{divisor} × 商の数字を計算し、いま見ている数の真下へ、右端をそろえて書きます。</span></li>
            <li><b>ひく</b><span>上の数から、いま書いた積をひきます。あまりは {divisor} より小さくなるはずです。</span></li>
            <li><b>おろす</b><span>わられる数の次の数字を、そのまま右へおろします。できた数で、また①へ戻ります。</span></li>
          </ol>
          <p className="place-note">途中で迷ったら、<b>「たてる → かける → ひく → おろす」</b>を指で一つずつ確認します。</p>
        </div>
      )}
    </div>
  );
}

export function WrittenMethod({ question, reveal = false }: { question: WrittenQuestion; reveal?: boolean }) {
  const info = methodInfo(question);
  if (!info) return null;
  if (info.kind === "add" || info.kind === "subtract") return <AddSubtractMethod question={question} info={info} reveal={reveal} />;
  if (info.kind === "multiply") return <MultiplyMethod question={question} info={info} reveal={reveal} />;
  return <DivideMethod question={question} info={info} reveal={reveal} />;
}
