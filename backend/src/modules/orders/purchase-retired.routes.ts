import { Router } from "express";
import { AppError } from "../../common/errors/app-error.js";

export function createRetiredPurchaseRouter(): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next(
      new AppError({
        code: "FORBIDDEN",
        statusCode: 410,
        message:
          "Guest purchasing has been retired. Sign in to your customer account. Contact support about an existing guest purchase.",
      }),
    );
  });

  return router;
}
