import { receiveWebhook } from "./kofi.js";
export const onRequest = (context) => receiveWebhook(context, "test");
