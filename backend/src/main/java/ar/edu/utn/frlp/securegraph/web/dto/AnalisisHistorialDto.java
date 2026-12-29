package ar.edu.utn.frlp.securegraph.web.dto;

import ar.edu.utn.frlp.securegraph.domain.entity.Analisis;

import java.time.LocalDateTime;

public record AnalisisHistorialDto(
        Long id,
        LocalDateTime fechaAnalisis,
        int components,
        int vulnerabilities
) {
    public static AnalisisHistorialDto from(Analisis analysis) {
        return new AnalisisHistorialDto(analysis.getId(), analysis.getFechaAnalisis(),
                analysis.getTotalComponentes(), analysis.getTotalVulnerabilidades());
    }
}
