import { tool } from "langchain";
import { z } from "zod";
import {
  CURRENCY,
  amountProblem,
  budgetPosition,
  categorySpend,
  spendingByCategory,
  totalSpent,
} from "../ledger/arithmetic.js";
import { categoryProblem } from "../ledger/book.js";

export const APPROVAL_FLAG = "addExpenseApproved";
export const MEMORY_ONLY_NOTICE = "Saved in server memory only. Every added expense is lost when the server restarts.";

const noArguments = z.object({});

export const isAddExpenseApproved = (config) => config?.configurable?.[APPROVAL_FLAG] === true;

export const buildToolkit = (ledger) => {
  const totalTool = tool(
    () => ({ currency: CURRENCY, totalSpent: totalSpent(ledger.entries()), entryCount: ledger.entries().length }),
    {
      name: "get_total_expenses",
      description: "Overall amount spent this month across every category. Use for 'how much have I spent' style questions.",
      schema: noArguments,
    },
  );

  const categoryTool = tool(
    ({ category }) => ({ currency: CURRENCY, ...categorySpend(ledger.entries(), category) }),
    {
      name: "get_category_expenses",
      description:
        "Amount spent in a single category. If the category has no records it returns recorded=false, amount 0 and the list of categories that do exist.",
      schema: z.object({
        category: z.string().describe("Category the user asked about, in lower case, e.g. 'food' or 'travel'"),
      }),
    },
  );

  const breakdownTool = tool(
    () => ({ currency: CURRENCY, ...spendingByCategory(ledger.entries()) }),
    {
      name: "get_expense_breakdown",
      description:
        "Spending grouped by category (largest first) with each category's amount, entry count and share of the total, plus the highest and lowest categories. Use it for comparisons and before giving any saving advice.",
      schema: noArguments,
    },
  );

  const budgetTool = tool(
    ({ plannedSpend }) => {
      if (plannedSpend !== undefined) {
        const problem = amountProblem(plannedSpend);
        if (problem) return { currency: CURRENCY, error: `plannedSpend: ${problem}` };
      }
      return { currency: CURRENCY, ...budgetPosition(ledger.entries(), ledger.budget(), plannedSpend) };
    },
    {
      name: "get_budget_status",
      description:
        "Monthly budget, amount spent, remaining balance and percent used. Pass plannedSpend when the user asks whether they can afford an extra purchase; the result then says whether it fits and by how much it would exceed the budget.",
      schema: z.object({
        plannedSpend: z
          .number()
          .optional()
          .describe("Optional extra amount in INR the user is considering spending. Omit for a plain budget check."),
      }),
    },
  );

  const addTool = tool(
    ({ category, amount }, config) => {
      const problem = amountProblem(amount) ?? categoryProblem(category);
      if (problem) return { saved: false, reason: problem };
      if (!isAddExpenseApproved(config)) {
        return {
          saved: false,
          reason: "not_authorized",
          howToApprove: 'Send the same request again with "authorizeAddExpense": true in the JSON body.',
        };
      }
      const entry = ledger.append({ category, amount });
      const entries = ledger.entries();
      return {
        saved: true,
        currency: CURRENCY,
        entry,
        categoryTotal: categorySpend(entries, entry.category).amount,
        budget: budgetPosition(entries, ledger.budget()),
        notice: MEMORY_ONLY_NOTICE,
      };
    },
    {
      name: "add_expense",
      description:
        "Records a new expense. Call it only when the user clearly asks to add or log an expense. The server checks the user's authorization itself and refuses to save without it.",
      schema: z.object({
        category: z.string().describe("Category for the new expense, e.g. 'food'"),
        amount: z.number().describe("Amount in INR; must be greater than zero"),
      }),
    },
  );

  return [totalTool, categoryTool, breakdownTool, budgetTool, addTool];
};
