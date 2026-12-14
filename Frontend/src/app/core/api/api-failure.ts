export class ApiFailure extends Error {
  constructor(
    public status: number,
    message: string,
    public requestId = '',
  ) {
    super(message);
  }
}
