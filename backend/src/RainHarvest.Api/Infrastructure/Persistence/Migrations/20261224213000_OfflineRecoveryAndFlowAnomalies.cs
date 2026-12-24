using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RainHarvest.Api.Infrastructure.Persistence.Migrations;

public partial class OfflineRecoveryAndFlowAnomalies : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "is_recovered",
            table: "readings",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.Sql(
            """
            CREATE TABLE telemetry_receipts (
                device_id character varying(64) NOT NULL,
                message_id character varying(96) NOT NULL,
                recorded_at timestamp with time zone NOT NULL,
                CONSTRAINT pk_telemetry_receipts PRIMARY KEY (device_id, message_id),
                CONSTRAINT fk_telemetry_receipts_devices_device_id
                    FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE
            );

            CREATE INDEX ix_telemetry_receipts_recorded_at
                ON telemetry_receipts (recorded_at);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP TABLE IF EXISTS telemetry_receipts;");
        migrationBuilder.DropColumn(name: "is_recovered", table: "readings");
    }
}
