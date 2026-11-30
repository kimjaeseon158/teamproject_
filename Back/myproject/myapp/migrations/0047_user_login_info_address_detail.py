from django.db import migrations

from myapp.encryption.fields import EncryptedTextField


class Migration(migrations.Migration):
    dependencies = [
        ("myapp", "0046_rate_history_salary_snapshot"),
    ]

    operations = [
        migrations.AddField(
            model_name="user_login_info",
            name="address_detail",
            field=EncryptedTextField(blank=True, default=""),
        ),
    ]
