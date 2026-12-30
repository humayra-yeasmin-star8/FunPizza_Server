# PizzaHub Server

Express + MongoDB API for PizzaHub, a pizza ordering and delivery platform.

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in
3. `npm run dev`

## Environment variables

| Name          | Purpose                                         |
| ------------- | ----------------------------------------------- |
| `PORT`        | Port to run on (default 5000)                   |
| `MONGODB_URI` | MongoDB connection string                       |
| `DB_NAME`     | Database name (default `pizzahubdb`)            |
| `CLIENT_URL`  | Client address, for CORS and token verification |

## How requests are protected

`verifyToken` checks the JWT against the client's public keys
(`CLIENT_URL/api/auth/jwks`), then loads the user from MongoDB. `requireRole`
checks the role stored there. No or bad token returns 401; a blocked user or the
wrong role returns 403.

## Routes

| Route         | Access    | Returns           |
| ------------- | --------- | ----------------- |
| `GET /`       | Public    | Health message    |
| `GET /api/me` | Signed in | The current user  |
| `GET /api/menu` | Public  | Menu items and the locations they're sold in |

`GET /api/menu` takes these optional filters:

| Query      | Values                                      |
| ---------- | ------------------------------------------- |
| `category` | `pizzas`, `drinks`, `sides`, `best-sellers` |
| `location` | A location name, such as `Gulshan`          |
| `sort`     | `price-asc`, `price-desc`                   |

Only approved and active items are returned.

### Admin routes

These need an admin's token. Lists take `page`, plus the filters shown.

| Route                              | Purpose                                                  |
| ---------------------------------- | -------------------------------------------------------- |
| `GET /api/admin/overview`          | Dashboard totals                                         |
| `GET /api/admin/users`             | List users (`search`, `role`)                            |
| `GET /api/admin/users/:id`         | One user's details                                       |
| `PATCH /api/admin/users/:id`       | Block or unblock (`isBlocked`)                           |
| `GET /api/admin/menu`              | List menu items (`search`, `status`, `category`)         |
| `PATCH /api/admin/menu/:id`        | Approve or reject (`status`), switch on/off (`isActive`) |
| `DELETE /api/admin/menu/:id`       | Delete a menu item                                       |
| `GET /api/admin/transactions`      | List payments (`status`). Read-only                      |
