export interface ApiMessage {
  message?: string;
}

export interface SignInResult {
  token?: string;
  message?: string;
  redirect?: string;
}

export interface ForgetResult {
  resetToken: string;
  message: string;
}

export interface AskResult {
  ticketNo?: string;
  message?: string;
}
