<?php

return [
    'service_url' => env('WHATSAPP_SERVICE_URL', 'http://127.0.0.1:3001'),
    'internal_token' => env('WHATSAPP_INTERNAL_TOKEN', ''),
    'request_timeout' => (int) env('WHATSAPP_SERVICE_TIMEOUT', 15),
    'ai' => [
        'provider' => env('AI_PROVIDER', 'openai'),
        'openai_api_key' => env('OPENAI_API_KEY', ''),
        'openai_model' => env('OPENAI_MODEL', 'gpt-4o-mini'),
        'openai_base_url' => env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
    ],
];
