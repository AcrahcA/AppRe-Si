using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ReSi.Api.Data;

#nullable disable

namespace ReSi.Api.Data.Migrations
{
    [DbContext(typeof(AppDbContext))]
    [Migration("20261218000000_AgregarTemaPreferido")]
    public partial class AgregarTemaPreferido : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TemaPreferido",
                table: "Estudiantes",
                type: "text",
                nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TemaPreferido",
                table: "Estudiantes");
        }
    }
}
