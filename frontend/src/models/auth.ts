export interface ApiMessage {
  message?: string;
}

export interface SignInResult {
  token?: string;
  message?: string;
}

export interface ForgetResult {
  resetToken: string;
  message: string;
  otpPreview?: string;
}

export interface AskResult {
  ticketNo?: string;
  message?: string;
}

export interface UploadResult {
  url: string;
  message: string;
}
