export interface ResponseState {
  type: "success" | "error";
  message: string;
}

export default function ResponseAlert({
  response,
}: {
  response: ResponseState | null;
}) {
  if (!response) return null;

  const isSuccess = response.type === "success";

  return (
    <div
      role={isSuccess ? "status" : "alert"}
      className={`mb-4 rounded-xl px-4 py-3 text-sm ${
        isSuccess
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
      }`}
    >
      {response.message}
    </div>
  );
}
