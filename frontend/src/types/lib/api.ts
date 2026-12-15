export interface SignInResponse {
  token?: string;
  msg?: string;
}

export interface SignUpResponse {
  msg?: string;
}

export interface ForgetResponse {
  token: string;
  msg: string;
  otp_preview?: string;
}

export interface OtpResponse {
  msg: string;
}

export interface AskResponse {
  no_ticket?: string;
  msg?: string;
}

export interface MsgResponse {
  msg: string;
}

export interface MsgOptionalResponse {
  msg?: string;
}
