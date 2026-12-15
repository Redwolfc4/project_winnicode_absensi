export interface ResponseState {
  type: "success" | "error" | "info" | "warning";
  message: string;
}

export interface ResponseAlertProps {
  response: ResponseState | null;
}
