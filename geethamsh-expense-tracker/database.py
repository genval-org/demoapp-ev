import sqlite3
from datetime import datetime

class Database:
    def __init__(self, db_path: str):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        conn = self._get_connection()
        try:
            cursor = conn.cursor()
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS expenses (
                    id          INTEGER PRIMARY KEY AUTOINCREMENT,
                    amount      REAL    NOT NULL,
                    description TEXT    NOT NULL,
                    category    TEXT    NOT NULL DEFAULT 'Other',
                    date        TEXT    NOT NULL,
                    created_at  TEXT    DEFAULT (datetime('now', 'localtime'))
                )
            """)
            conn.commit()
        finally:
            conn.close()

    def add_expense(self, amount: float, description: str, category: str, date: str) -> int:
        conn = self._get_connection()
        try:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO expenses (amount, description, category, date)
                VALUES (?, ?, ?, ?)
            """, (float(amount), description, category, date))
            conn.commit()
            return cursor.lastrowid
        finally:
            conn.close()

    def get_expenses(self, month: str = None, category: str = None) -> list:
        conn = self._get_connection()
        try:
            cursor = conn.cursor()
            query  = "SELECT * FROM expenses WHERE 1=1"
            params = []

            if month:
                query += " AND strftime('%Y-%m', date) = ?"
                params.append(month)

            if category and category.lower() != "all":
                query += " AND LOWER(category) = LOWER(?)"
                params.append(category)

            query += " ORDER BY date DESC, created_at DESC"
            cursor.execute(query, params)
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
        finally:
            conn.close()

    def get_summary(self) -> dict:
        conn = self._get_connection()
        try:
            cursor = conn.cursor()

            cursor.execute("""
                SELECT COALESCE(SUM(amount), 0) AS total
                FROM expenses
                WHERE strftime('%Y-%m', date) = strftime('%Y-%m', 'now')
            """)
            monthly_total = cursor.fetchone()["total"]

            cursor.execute("""
                SELECT COUNT(*) AS count
                FROM expenses
                WHERE strftime('%Y-%m', date) = strftime('%Y-%m', 'now')
            """)
            monthly_count = cursor.fetchone()["count"]

            cursor.execute("""
                SELECT COALESCE(SUM(amount), 0) AS total
                FROM expenses
            """)
            total_all_time = cursor.fetchone()["total"]

            cursor.execute("""
                SELECT
                    category,
                    COALESCE(SUM(amount), 0) AS total
                FROM expenses
                WHERE strftime('%Y-%m', date) = strftime('%Y-%m', 'now')
                GROUP BY category
                ORDER BY total DESC
            """)
            by_category = {
                row["category"]: round(row["total"], 2)
                for row in cursor.fetchall()
            }

            cursor.execute("""
                SELECT
                    strftime('%Y-%m', date) AS month,
                    COALESCE(SUM(amount), 0) AS total
                FROM expenses
                WHERE date >= date('now', '-6 months')
                GROUP BY strftime('%Y-%m', date)
                ORDER BY month ASC
            """)
            monthly_trend = [
                {"month": row["month"], "total": round(row["total"], 2)}
                for row in cursor.fetchall()
            ]

            top_category = (
                max(by_category, key=by_category.get)
                if by_category else "N/A"
            )
            avg_per_transaction = (
                round(monthly_total / monthly_count, 2)
                if monthly_count > 0 else 0
            )

            return {
                "monthly_total":       round(monthly_total, 2),
                "monthly_count":       monthly_count,
                "total_all_time":      round(total_all_time, 2),
                "by_category":         by_category,
                "monthly_trend":       monthly_trend,
                "top_category":        top_category,
                "avg_per_transaction": avg_per_transaction
            }
        finally:
            conn.close()

    def delete_expense(self, expense_id: int):
        conn = self._get_connection()
        try:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM expenses WHERE id = ?", (expense_id,))
            conn.commit()
        finally:
            conn.close()