import { z } from "zod";

/** Preserve omitted PATCH fields: Zod 4 otherwise applies create defaults inside partial objects. */
export function patchSchema<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  return z.unknown().transform((input, context): Partial<z.output<typeof schema>> => {
    const object = z.record(z.string(), z.unknown()).safeParse(input);
    if (!object.success) {
      for (const issue of object.error.issues) context.addIssue({ ...issue });
      return z.NEVER;
    }
    const mask = Object.fromEntries(Object.keys(object.data).filter((key) =>
      key in schema.shape && object.data[key] !== undefined
    ).map((key) => [key, true])) as Parameters<typeof schema.pick>[0];
    const result = schema.pick(mask).safeParse(input);
    if (!result.success) {
      for (const issue of result.error.issues) context.addIssue({ ...issue });
      return z.NEVER;
    }
    return Object.fromEntries(Object.entries(result.data).filter(([key]) =>
      Object.prototype.hasOwnProperty.call(input, key)
    )) as Partial<z.output<typeof schema>>;
  });
}
