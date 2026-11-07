import { http, HttpResponse } from "msw";
import configExample from "../../../contracts/examples/config.ok.json";

export const handlers = [
  http.get("/api/config", () => HttpResponse.json(configExample)),
];
