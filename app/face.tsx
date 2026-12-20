export default function Face({ index: i }: { index: number }) {
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="19" />
      {i === 4 ? (
        <path d="M12 19q3-6 6 0m8 0q3-6 6 0" />
      ) : (
        <path strokeWidth="3" d="M15.5 18v.5m13-.5v.5" />
      )}
      <path
        d={
          [
            "M13 32Q22 19 31 32",
            "M15 30Q22 23 29 30",
            "M15 28H29",
            "M14 26Q22 35 30 26",
            "M12 25Q22 40 32 25",
          ][i]
        }
      />
    </svg>
  );
}
